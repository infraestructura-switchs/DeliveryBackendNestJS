import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { hash } from 'bcryptjs';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { resolvePhpActor } from './admin-identity.js';
import type { PoolConnection } from 'mariadb';
import { SECURITY_USERS_QUERIES as Q } from './security-users.queries.js';
type Row=Record<string,unknown>;
export function securityUserId(id:string):string {
  if(!/^[1-9]\d{0,18}$/.test(id)||BigInt(id)>9223372036854775807n)throw new BadRequestException();
  return id;
}
function publicRow(row:Row):Row {
  return Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='bigint'?v.toString():v]));
}
@Injectable()
export class SecurityUsersService {
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase){}
  async list(q='',type='all',status='all'){
    if(typeof q!=='string'||q.length>191||!['all','staff','rider','client','unlinked'].includes(type)||!['all','0','1'].includes(status))
      throw new BadRequestException();
    const search=q.trim();
    return (await this.db.select<Row>(Q.list,[search,search,search,search,type,type,type,type,type,status,status])).map(publicRow);
  }
  async detail(id:string):Promise<Row & {rider:Row|null;client:Row|null;documents:Row[]}>{
    const uid=securityUserId(id);
    const [row]=await this.db.select<Row>(Q.detail,[uid]);
    if(!row)throw new NotFoundException();
    const [riders,clients,documents]=await Promise.all([this.db.select<Row>(Q.rider,[uid]),this.db.select<Row>(Q.client,[uid]),
      this.db.select<Row>(Q.documents,[row.identification_document_id??0])]);
    return {...publicRow(row),rider:riders[0]?publicRow(riders[0]):null,client:clients[0]?publicRow(clients[0]):null,documents:documents.map(publicRow)};
  }
  private async target(c:PoolConnection,id:string,actor:number){
    const phpActor = await resolvePhpActor(c, actor);
    const rows=await c.execute('SELECT id,rol_id,email,status FROM users WHERE id=? FOR UPDATE',[securityUserId(id)]) as Row[];
    if(!rows.length)throw new NotFoundException();
    const role = Number(rows[0]!.rol_id);
    if (![0, 1, 2, 3, 4].includes(role)) throw new ForbiddenException();
    return { row: rows[0]!, actor: phpActor };
  }
  async updateIdentity(id:string,value:unknown,actor:number){
    const b=identityInput(value),uid=securityUserId(id);
    return this.writer.transaction(async c=>{
      const target = await this.target(c, uid, actor);

      const staff = await lockStaffLoginBridge(c, target.row);
      if (Number(target.row.rol_id) !== 0 && b.status === 0) {
        if (String(target.actor.id) === uid) throw new ConflictException();
        if (Number(target.row.rol_id) === 1 && Number(target.row.status) === 1) {
          const active = await c.execute('SELECT id FROM users WHERE rol_id=1 AND status=1 ORDER BY id FOR UPDATE') as Row[];
          if (active.length <= 1) throw new ConflictException();
        }
      }
      if (staff) {
        const duplicateLogin = await c.execute('SELECT id FROM admin WHERE LOWER(username)=LOWER(?) AND id<>? FOR UPDATE', [b.email, staff.id]) as Row[];
        if (duplicateLogin.length) throw new ConflictException();
      }
      const docs=await c.execute('SELECT id FROM identification_documents WHERE id=?',[b.doc]) as Row[];
      if(!docs.length)throw new BadRequestException('Documento inválido');
      const duplicate=await c.execute('SELECT id FROM users WHERE email=? AND id<>? FOR UPDATE',[b.email,uid]) as Row[];
      if(duplicate.length)throw new ConflictException('Correo existente');
      const riders=await c.execute('SELECT id FROM rider WHERE user_id=? FOR UPDATE',[uid]) as Row[];
      const clients=await c.execute('SELECT id FROM client WHERE user_id=? FOR UPDATE',[uid]) as Row[];
      if(riders.length>1||clients.length>1)throw new ConflictException('Vínculos duplicados');
      await c.execute('UPDATE users SET name=?,email=?,phone_code=?,phone_number=?,status=?,identification_document_id=?,identification_number=?,updated_at=NOW() WHERE id=?',
        [b.name,b.email,b.code,b.phone,b.status,b.doc,b.number,uid]);
      if(riders.length)await c.execute('UPDATE rider SET name=?,email=?,mobile=?,identification_document_id=?,identification_number=? WHERE id=?',
        [b.name,b.email,b.phone,b.doc,b.number,riders[0]!.id]);
      if(clients.length)await c.execute('UPDATE client SET name=?,email=?,mobile=?,ccode=?,identification_document_id=?,identification_number=? WHERE id=?',
        [b.name,b.email,b.phone,b.code,b.doc,b.number,clients[0]!.id]);
      if (staff) await c.execute('UPDATE admin SET username=?,status=? WHERE id=?', [b.email, b.status, staff.id]);
      return {ok:true};
    });
  }
  async updatePassword(id:string,value:unknown,actor:number){
    if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException();
    const b=value as Row;
    if(Object.keys(b).some(k=>!['password','confirm'].includes(k))||typeof b.password!=='string'||
      b.password.length<4||Buffer.byteLength(b.password)>72||b.password!==b.confirm)throw new BadRequestException();
    const password=await hash(b.password,12),uid=securityUserId(id);
    return this.writer.transaction(async c=>{
      const target = await this.target(c, uid, actor);
      const staff = await lockStaffLoginBridge(c, target.row);
      if (staff) await c.execute('UPDATE admin SET password=? WHERE id=?', [password, staff.id]);
      await c.execute('UPDATE users SET password=?,updated_at=NOW() WHERE id=?',[password,uid]);
      return {ok:true};
    });
  }
}

export function identityInput(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException();
  const b=value as Row;
  if(Object.keys(b).some(k=>!['name','email','phone_code','phone_number','status','document_id','document_number'].includes(k)))throw new BadRequestException();
  const text=(v:unknown,max:number)=>{if(typeof v!=='string'||v.trim().length>max)throw new BadRequestException();return v.trim();};
  const name=text(b.name,191),email=text(b.email,191),code=text(b.phone_code,32),phone=text(b.phone_number,191),number=text(b.document_number,64);
  if(!name||!email||!number||/^PENDIENTE-/i.test(number)||![0,1].includes(b.status as number))throw new BadRequestException();
  return {name,email,code,phone,number,status:Number(b.status),doc:securityUserId(String(b.document_id??''))};
}

async function lockStaffLoginBridge(c: PoolConnection, row: Row): Promise<Row | null> {
  const role = Number(row.rol_id);
  if (role === 0) return null;
  const matches = await c.execute(
    'SELECT id,rol_id,status FROM admin WHERE LOWER(username)=LOWER(?) ORDER BY id FOR UPDATE',
    [row.email],
  ) as Row[];
  if (matches.length !== 1 || Number(matches[0]!.rol_id) !== role ||
      Number(matches[0]!.status) !== Number(row.status)) throw new ConflictException();
  return matches[0]!;
}
