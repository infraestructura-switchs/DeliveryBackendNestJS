import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { hash } from 'bcryptjs';
import type { PoolConnection } from 'mariadb';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { ReadDatabase } from '../database/read-database.js';
import { READ_QUERIES } from '../database/read-queries.js';

type Admin = { id:number; username:string; rol_id:number; status:number };
type Input = { username:string; password?:string; password_confirm?:string; rol_id:number; status:number };
function invalid(): never { throw new BadRequestException('Datos inválidos'); }
function idOf(v:unknown):number {
  if(!/^\d+$/.test(String(v)) || !Number.isSafeInteger(Number(v)) || Number(v)<1 || Number(v)>2147483647) return invalid();
  return Number(v);
}
function object(v:unknown):Record<string,unknown> {
  if(!v || typeof v!=='object' || Array.isArray(v)) return invalid();
  return v as Record<string,unknown>;
}
function username(v:unknown):string {
  if(typeof v!=='string'||!v.trim()||v.trim().length>255) return invalid();
  return v.trim();
}
function password(v:unknown, confirm:unknown, required:boolean):string|undefined {
  if((v===undefined||v==='')&&(confirm===undefined||confirm==='')&&!required) return undefined;
  if(typeof v!=='string'||v.length<4||Buffer.byteLength(v)>72||v!==confirm) return invalid();
  return v;
}
function role(v:unknown):number {
  if((typeof v!=='number'&&typeof v!=='string')||!/^[1-5]$/.test(String(v)))return invalid();
  return Number(v);
}
function status(v:unknown):number {
  if((typeof v!=='number'&&typeof v!=='string')||!/^[01]$/.test(String(v)))return invalid();
  return Number(v);
}
function input(v:unknown,create:boolean):Input {
  const b=object(v);
  if(Object.keys(b).some(k=>!['username','password','password_confirm','rol_id','status'].includes(k)))return invalid();
  const name=username(b.username);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(name))return invalid();
  return {username:name,password:password(b.password,b.password_confirm,create),
    rol_id:role(b.rol_id),status:status(b.status)};
}
async function rows<T>(c:PoolConnection,sql:string,args:unknown[]=[]):Promise<T[]> {
  return await c.query(sql,args) as T[];
}
@Injectable()
export class SystemAdminService {
  constructor(private readonly writer:RateWriteDatabase, private readonly reader:ReadDatabase) {}
  private async lock(c:PoolConnection):Promise<Admin[]> {
    return rows<Admin>(c,'SELECT id,username,rol_id,status FROM admin ORDER BY id FOR UPDATE');
  }
  private target(all:Admin[],id:number) {
    const a=all.find(x=>Number(x.id)===id);
    if(!a)throw new NotFoundException('Administrador no encontrado');
    return a;
  }
  private actor(all:Admin[],id:number|undefined) {
    const a=all.find(x=>Number(x.id)===id);
    if(!a||Number(a.rol_id)!==1||Number(a.status)!==1)throw new ForbiddenException();
  }
  private protect(all:Admin[],target:Admin,actor:number,nextRole:number,nextStatus:number) {
    if(Number(target.id)===actor && (nextRole!==Number(target.rol_id)||nextStatus!==Number(target.status)))
      throw new ForbiddenException('No puedes cambiar tu propio rol o estado');
    if(Number(target.rol_id)===1&&Number(target.status)===1&&(nextRole!==1||nextStatus!==1)
      &&all.filter(a=>Number(a.rol_id)===1&&Number(a.status)===1).length<=1)
      throw new ConflictException('Debe permanecer un administrador activo');
  }
  async list() {
    return this.reader.select<Admin>(READ_QUERIES.adminList);
  }
  async roles() {
    return (await this.reader.select<{rol_id:number}>(READ_QUERIES.adminRoles)).map(r=>Number(r.rol_id)).filter(id=>id>=1&&id<=5);
  }
  async profile(id:number) {
    const a=await this.reader.select<Admin>(READ_QUERIES.adminProfile,[idOf(id)]);
    if(!a[0])throw new NotFoundException();
    return a[0];
  }
  async updateProfile(id:number,v:unknown) {
    const b=object(v);
    if(Object.keys(b).some(k=>!['username','password','password_confirm'].includes(k)))return invalid();
    const name=username(b.username);
    if(typeof b.password!=='string'||!b.password||Buffer.byteLength(b.password)>72||b.password!==b.password_confirm)return invalid();
    const pw=b.password;
    const hashed=pw?await hash(pw,12):undefined;
    return this.writer.transaction(async c=>{
      const all=await this.lock(c);
      if(Number(this.target(all,idOf(id)).status)!==1)throw new ForbiddenException();
      const dup=await rows<{id:number}>(c,'SELECT id FROM admin WHERE username=? AND id<>?',[name,id]);
      if(dup.length)throw new ConflictException('Usuario existente');
      if(hashed)await c.query('UPDATE admin SET username=?,password=? WHERE id=?',[name,hashed,id]);
      else await c.query('UPDATE admin SET username=? WHERE id=?',[name,id]);
      return {ok:true};
    });
  }
  async save(actor:number|undefined,id:string|undefined,v:unknown) {
    const b=input(v,id===undefined),targetId=id===undefined?undefined:idOf(id);
    const hashed=b.password?await hash(b.password,12):undefined;
    return this.writer.transaction(async c=>{
      const all=await this.lock(c);
      this.actor(all,actor);
      const available=await rows<{rol_id:number}>(c,'SELECT rol_id FROM rol WHERE rol_id=?',[b.rol_id]);
      if(!available.length)throw new BadRequestException('El rol no está disponible en este entorno');
      if(targetId!==undefined)this.protect(all,this.target(all,targetId),actor!,b.rol_id,b.status);
      const dup=await rows<{id:number}>(c,'SELECT id FROM admin WHERE username=? AND (? IS NULL OR id<>?)',[b.username,targetId??null,targetId??null]);
      if(dup.length)throw new ConflictException('Usuario existente');
      if(targetId===undefined) {
        await c.query('INSERT INTO admin(username,password,rol_id,status) VALUES (?,?,?,?)',[b.username,hashed!,b.rol_id,b.status]);
      } else if(hashed) {
        await c.query('UPDATE admin SET username=?,password=?,rol_id=?,status=? WHERE id=?',[b.username,hashed,b.rol_id,b.status,targetId]);
      } else {
        await c.query('UPDATE admin SET username=?,rol_id=?,status=? WHERE id=?',[b.username,b.rol_id,b.status,targetId]);
      }
      return {ok:true};
    });
  }
  async status(actor:number,id:string,v:unknown) {
    const b=object(v);if(Object.keys(b).some(k=>k!=='status'))return invalid();
    const next=status(b.status),targetId=idOf(id);
    return this.writer.transaction(async c=>{
      const all=await this.lock(c),target=this.target(all,targetId);
      this.actor(all,actor);
      this.protect(all,target,actor,Number(target.rol_id),next);
      await c.query('UPDATE admin SET status=? WHERE id=?',[next,targetId]);
      return {ok:true};
    });
  }
  async remove(actor:number,id:string) {
    const targetId=idOf(id);
    if(actor===targetId)throw new ForbiddenException('No puedes eliminar tu cuenta');
    return this.writer.transaction(async c=>{
      const all=await this.lock(c),target=this.target(all,targetId);
      this.actor(all,actor);
      this.protect(all,target,actor,0,0);
      await c.query('DELETE FROM admin WHERE id=?',[targetId]);
      return {ok:true};
    });
  }
}
