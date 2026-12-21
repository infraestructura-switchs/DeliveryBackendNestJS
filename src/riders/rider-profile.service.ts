import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { hash } from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { ReadDatabase } from '../database/read-database.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { RIDER_QUERIES as Q } from './rider-queries.js';
import { ledgerJsonRow } from './riders.service.js';

type Row=Record<string,unknown>;
const invalid=():never=>{throw new BadRequestException('Datos de repartidor inválidos');};
export function riderProfileInput(value:unknown,editing=false) {
  const keys=['name','mobile','email','password','city_id','aid','address','have_uniform','status','identification_document_id','identification_number'];
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))return invalid();
  const b=value as Row;
  const str=(k:string,max:number,required=true)=>{const v=b[k]??'';if(typeof v!=='string'||v.length>max||(required&&!v.trim()))return invalid();return v.trim();};
  const flag=(k:string)=>{const v=b[k];if(![0,1,'0','1'].includes(v as string|number))return invalid();return Number(v);};
  const email=str('email',255),mobile=str('mobile',30),number=str('identification_number',64);
  const password=b.password??'';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d+$/.test(mobile)||/^PENDIENTE-/i.test(number)||typeof password!=='string'||Buffer.byteLength(password)>72||(!editing&&!password.trim()))return invalid();
  return {name:str('name',255),mobile,email,password,city:positiveId(b.city_id),area:positiveId(b.aid),address:str('address',65535,false),
    uniform:flag('have_uniform'),status:flag('status'),doc:positiveId(b.identification_document_id),number};
}

@Injectable()
export class RiderProfileService {
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase){}
  async options(){const [cities,areas,documents]=await Promise.all([this.db.select<Row>(Q.formCities),this.db.select<Row>(Q.formAreas),this.db.select<Row>(Q.formDocuments)]);
    return {cities:cities.map(ledgerJsonRow),areas:areas.map(ledgerJsonRow),documents:documents.map(ledgerJsonRow)};}
  async get(id:number){const rows=await this.db.select<Row>(Q.formRider,[id]);if(!rows.length)throw new NotFoundException();return ledgerJsonRow(rows[0]!);}
  async password(id:number,value:unknown){
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['password','confirm'].includes(k)))return invalid();
    const {password,confirm}=value as Row;
    if(typeof password!=='string'||password!==confirm||Buffer.byteLength(password)<4||Buffer.byteLength(password)>72)return invalid();
    const passwordHash=await hash(password,10);
    try{await this.writer.transaction(async c=>{
      const riders=await c.execute('SELECT user_id FROM rider WHERE id=? FOR UPDATE',[id]) as Row[];
      if(!riders.length)throw new NotFoundException();const uid=Number(riders[0]!.user_id??0);
      if(!uid)throw new ConflictException('Repartidor sin usuario vinculado');
      const users=await c.execute('SELECT id,rol_id FROM users WHERE id=? FOR UPDATE',[uid]) as Row[];
      if(!users.length||Number(users[0]!.rol_id)!==0)throw new ConflictException('Usuario vinculado inválido');
      await c.execute('UPDATE users SET password=?,updated_at=NOW() WHERE id=?',[passwordHash,uid]);
    });return {ok:true};}catch(e){if(e instanceof HttpException)throw e;throw new ServiceUnavailableException('No se pudo completar la operación');}
  }
  async save(value:unknown,id?:number) {
    const a=riderProfileInput(value,!!id);
    // PHP stores bcrypt hashes on users. Hash before acquiring database locks.
    const passwordHash=a.password.trim()?await hash(a.password,10):undefined;
    const fallbackHash=id?await hash(randomBytes(24).toString('hex'),10):undefined;
    try {await this.writer.transaction(async c=>{
      const area=await c.execute("SELECT id FROM area_db WHERE id=? AND city_id=? AND (status='1' OR status='Activo') FOR UPDATE",[a.area,a.city]) as Row[];
      const doc=await c.execute('SELECT id FROM identification_documents WHERE id=? AND is_enabled=1 FOR UPDATE',[a.doc]) as Row[];
      if(!area.length||!doc.length)throw new BadRequestException('Área o documento inválido');
      const duplicate=await c.execute('SELECT id FROM rider WHERE (email=? OR mobile=?) AND (?=0 OR id<>?) LIMIT 1 FOR UPDATE',[a.email,a.mobile,id??0,id??0]) as Row[];
      if(duplicate.length)throw new ConflictException('Correo o móvil ya registrado');
      let riderId=id, userId=0;
      if(id){
        const rows=await c.execute('SELECT id,user_id FROM rider WHERE id=? FOR UPDATE',[id]) as Row[];
        if(!rows.length)throw new NotFoundException();userId=Number(rows[0]!.user_id??0);
        if(userId){const users=await c.execute('SELECT id,rol_id FROM users WHERE id=? FOR UPDATE',[userId]) as Row[];
          if(!users.length||Number(users[0]!.rol_id)!==0)throw new ConflictException('Usuario vinculado inválido');
          const emails=await c.execute('SELECT id FROM users WHERE email=? AND id<>? LIMIT 1 FOR UPDATE',[a.email,userId]) as Row[];
          if(emails.length)throw new ConflictException('Correo de usuario en uso');
          await c.execute('UPDATE users SET name=?,email=?,phone_number=?,status=?,identification_document_id=?,identification_number=?,updated_at=NOW() WHERE id=?',[a.name,a.email,a.mobile,a.status,a.doc,a.number,userId]);
          if(passwordHash)await c.execute('UPDATE users SET password=?,updated_at=NOW() WHERE id=?',[passwordHash,userId]);
          // PHP identification synchronization also updates a linked client profile.
          await c.execute('UPDATE client SET identification_document_id=?,identification_number=? WHERE user_id=?',[a.doc,a.number,userId]);
        }
      }
      if(!userId){
        let email=a.email;
        for(let n=0;;n++){
          const exists=await c.execute('SELECT id FROM users WHERE email=? LIMIT 1 FOR UPDATE',[email]) as Row[];
          if(!exists.length)break;
          if(n>=100)throw new ConflictException('Correo de usuario en uso');
          const [local,domain]=a.email.split('@');email=`${local}+dup${n+1}@${domain}`;
        }
        const created=await c.execute("INSERT INTO users(name,email,phone_number,phone_code,password,rol_id,status,locale,identification_document_id,identification_number,created_at,updated_at) VALUES (?,?,?,?,?,0,?,'es',?,?,NOW(),NOW())",[a.name,email,a.mobile,'',passwordHash??fallbackHash,a.status,a.doc,a.number]) as {insertId:number|bigint};
        userId=Number(created.insertId);
      }
      if(riderId){await c.execute('UPDATE rider SET user_id=?,name=?,mobile=?,email=?,aid=?,city_id=?,address=?,have_uniform=?,status=?,identification_document_id=?,identification_number=? WHERE id=?',[userId,a.name,a.mobile,a.email,a.area,a.city,a.address,a.uniform,a.status,a.doc,a.number,riderId]);}
      else {const created=await c.execute('INSERT INTO rider(user_id,name,mobile,email,aid,city_id,address,have_uniform,status,identification_document_id,identification_number) VALUES (?,?,?,?,?,?,?,?,?,?,?)',[userId,a.name,a.mobile,a.email,a.area,a.city,a.address,a.uniform,a.status,a.doc,a.number]) as {insertId:number|bigint};riderId=Number(created.insertId);}
      const cash=await c.execute('SELECT id FROM cash_registers WHERE rider_id=? LIMIT 1 FOR UPDATE',[riderId]) as Row[];
      if(!cash.length)await c.execute('INSERT INTO cash_registers(rider_id,name,is_active,created_at,updated_at) VALUES (?,?,1,NOW(),NOW())',[riderId,'Caja '+a.name]);
    });return {ok:true};}catch(e){if(e instanceof HttpException)throw e;throw new ServiceUnavailableException('No se pudo completar la operación');}
  }
}
