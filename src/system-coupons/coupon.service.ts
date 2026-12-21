import { TransactionOutcomeUnknown } from '../database/rate-write-database.js';
import { SystemMediaService } from '../system-media/system-media.service.js';
import { systemImageUrl } from '../system-media/system-media.controller.js';
import type { CatalogUpload } from '../catalog/image-validation.js';
import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { PoolConnection } from 'mariadb';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { COUPON_QUERIES } from './coupon-queries.js';

function invalid():never {throw new BadRequestException('Datos inválidos');}
export function couponId(value:unknown):number {
  if((typeof value!=='number'&&typeof value!=='string')||!/^\d+$/.test(String(value)))return invalid();
  const n=Number(value);
  if(!Number.isSafeInteger(n)||n<1||n>2147483647)return invalid();
  return n;
}
function text(v:unknown,required=false):string {
  if(typeof v!=='string'||v.length>65535||(required&&!v.trim()))return invalid();
  return v;
}
function date(v:unknown):string {
  const s=text(v,true);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||s<'1000-01-01'||s>'9999-12-31')return invalid();
  const d=new Date(s+'T00:00:00Z');
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)return invalid();
  return s;
}
function integer(v:unknown):number {
  if((typeof v!=='string'&&typeof v!=='number')||! /^-?\d+$/.test(String(v)))return invalid();
  const n=Number(v);
  if(!Number.isSafeInteger(n)||n< -2147483648||n>2147483647)return invalid();
  return n;
}
export function couponValues(value:unknown):[string,string,string,string,string,number,number] {
  if(!value||typeof value!=='object'||Array.isArray(value))return invalid();
  const b=value as Record<string,unknown>;
  if(Object.keys(b).some(k=>!['ccode','ctitle','cdate','cdesc','cvalue','minamt','cstatus'].includes(k)))return invalid();
  const status=integer(b.cstatus);
  if(status!==0&&status!==1)return invalid();
  const code=text(b.ccode,true);if(code.length>8)return invalid();
  return [code,text(b.ctitle,true),date(b.cdate),text(b.cdesc??''),String(integer(b.cvalue)),integer(b.minamt),status];
}
@Injectable()
export class SystemCouponsService {
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase,private readonly media:SystemMediaService){}
  async list() {
    const rows=await this.db.select<Record<string,unknown>>(COUPON_QUERIES.systemCouponsList);
    return rows.map((r,i)=>({id:r.id,serial:i+1,ccode:r.c_title,ctitle:r.ctitle,cdate:r.cdate,
      cdesc:r.c_desc,cvalue:r.c_value,minamt:r.min_amt,cstatus:r.status,hasImage:!!r.c_img,imageUrl:systemImageUrl(r.c_img)}));
  }
  private async lock(c:PoolConnection,id:number) {
    const rows=await c.execute('SELECT id FROM tbl_coupon WHERE id=? FOR UPDATE',[id]) as unknown[];
    if(!rows.length)throw new NotFoundException('Registro no encontrado');
  }
  private async write(fn:(c:PoolConnection)=>Promise<void>) {
    try{await this.writer.transaction(fn);return {ok:true};}
    catch(e) {
      if(e instanceof HttpException)throw e;
      const n=(e as {errno?:number})?.errno;
      if(n===1451)throw new ConflictException('El registro tiene dependencias');
      if(n===1452||n===1264||n===1292||n===1366||n===1406)throw new BadRequestException('Datos inválidos');
      throw new ServiceUnavailableException('No fue posible completar la operación');
    }
  }
  async create(body:unknown,file?:CatalogUpload) {
    const [code,title,date,desc,value,min,status]=couponValues(body);
    if(!file)throw new BadRequestException('Imagen requerida');
    const ref=await this.media.save('coupon',file);
    try{return await this.write(async c=>{await c.execute(
      'INSERT INTO tbl_coupon(c_img,c_desc,c_value,c_title,status,cdate,ctitle,min_amt) VALUES (?,?,?,?,?,?,?,?)',
      [ref,desc,value,code,status,date,title,min]);});}
    catch(e){if(!(e instanceof TransactionOutcomeUnknown))await this.media.removeCreated(ref).catch(()=>undefined);throw e;}
  }
  async update(id:number,body:unknown,file?:CatalogUpload) {
    const [code,title,date,desc,value,min,status]=couponValues(body);
    const ref=file?await this.media.save('coupon',file):undefined;
    try{return await this.write(async c=>{
      await this.lock(c,id);
      await c.execute('UPDATE tbl_coupon SET c_desc=?,c_value=?,c_title=?,status=?,cdate=?,ctitle=?,min_amt=? WHERE id=?',
        [desc,value,code,status,date,title,min,id]);
      if(ref)await c.execute('UPDATE tbl_coupon SET c_img=? WHERE id=?',[ref,id]);
    });}catch(e){if(ref&&!(e instanceof TransactionOutcomeUnknown))await this.media.removeCreated(ref).catch(()=>undefined);throw e;}
  }
}
