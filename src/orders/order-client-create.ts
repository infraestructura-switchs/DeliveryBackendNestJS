import { BadRequestException, ConflictException } from '@nestjs/common';
import { hash } from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import type { PoolConnection } from 'mariadb';
import { positiveId } from '../clients-allies/partners.service.js';

type Row=Record<string,unknown>;
export function parseOrderClient(value:unknown) {
  const invalid=():never=>{throw new BadRequestException('Datos de cliente inválidos');};
  if(!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).some(k=>!['name','mobile','email','ccode','documentId','documentNumber'].includes(k)))return invalid();
  const b=value as Row;
  const str=(key:string,max:number,required=false)=>{const v=b[key]??'';if(typeof v!=='string'||v.length>max||(required&&!v.trim()))return invalid();return v.trim();};
  const name=str('name',120,true),mobile=str('mobile',20,true),email=str('email',120),ccode=str('ccode',8)||'+57',number=str('documentNumber',64,true);
  if(!/\d/.test(mobile)||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||/^PENDIENTE-/i.test(number))return invalid();
  return {name,mobile,email,ccode,documentId:positiveId(b.documentId),number};
}
export async function prepareOrderClient() {
  // PHP uses the last digits of the mobile. Use a random credential for the local account.
  const password=randomBytes(18).toString('base64url');
  return {password,passwordHash:await hash(password,10)};
}
export async function insertOrderClient(c:PoolConnection,a:ReturnType<typeof parseOrderClient>,credentials:Awaited<ReturnType<typeof prepareOrderClient>>) {
  const docs=await c.execute('SELECT id FROM identification_documents WHERE id=? AND is_enabled=1 FOR UPDATE',[a.documentId]) as Row[];
  if(!docs.length)throw new BadRequestException('Documento inválido');
  const duplicates=await c.execute('SELECT id FROM client WHERE mobile=? OR (?<>\'\' AND email=?) LIMIT 1 FOR UPDATE',[a.mobile,a.email,a.email]) as Row[];
  if(duplicates.length)throw new ConflictException('El móvil o correo ya está registrado');
  let accountEmail=a.email||'client+'+randomBytes(12).toString('hex')+'@local.invalid';
  const original=accountEmail;
  for(let n=0;;n++){
    const found=await c.execute('SELECT id FROM users WHERE email=? LIMIT 1 FOR UPDATE',[accountEmail]) as Row[];
    if(!found.length)break;
    if(n>=100)throw new ConflictException('Correo de usuario en uso');
    const at=original.lastIndexOf('@');accountEmail=original.slice(0,at)+'+dup'+(n+1)+original.slice(at);
  }
  const user=await c.execute("INSERT INTO users(name,email,phone_number,phone_code,password,rol_id,status,locale,identification_document_id,identification_number,created_at,updated_at) VALUES (?,?,?,?,?,0,1,'es',?,?,NOW(),NOW())",
    [a.name,accountEmail,a.mobile,a.ccode,credentials.passwordHash,a.documentId,a.number]) as {insertId:number|bigint};
  const client=await c.execute("INSERT INTO client(user_id,name,imei,email,mobile,rdate,ccode,status,wallet,identification_document_id,identification_number) VALUES (?,?,'',?,?,NOW(),?,1,0,?,?)",
    [user.insertId,a.name,a.email,a.mobile,a.ccode,a.documentId,a.number]) as {insertId:number|bigint};
  return {id:String(client.insertId),name:a.name,email:a.email,mobile:a.mobile,password:credentials.password};
}
