import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { PARTNER_QUERIES as Q } from './partner-queries.js';

type Row=Record<string,unknown>;
export function publicPartnerRow(row:Row):Row {
  return Object.fromEntries(Object.entries(row).map(([key,value])=>[key,typeof value==='bigint'?value.toString():value]));
}
const invalid=():never=>{throw new BadRequestException('Datos inválidos');};
export function positiveId(value:unknown):number {
  if((typeof value!=='string'&&typeof value!=='number')||!/^\d+$/.test(String(value)))return invalid();
  const id=Number(value);if(!Number.isSafeInteger(id)||id<1||id>2147483647)return invalid();return id;
}
function text(v:unknown,max=65535,required=true):string {
  if(typeof v!=='string'||v.length>max||(required&&!v.trim()))return invalid();return v;
}
function obj(v:unknown,keys:string[]):Row {
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))return invalid();return v as Row;
}
function bit(v:unknown):number {
  if(!['0','1',0,1].includes(v as string|number))return invalid();return Number(v);
}
function decimal(v:unknown):string {
  const s=text(v,32,false)||'0';if(!/^-?\d{1,14}(?:\.\d{1,6})?$/.test(s))return invalid();return s;
}
export function allyInput(v:unknown) {
  const b=obj(v,['name_','nit','email','phone','whatapp_number','address_id','have_uniform','box_types','status','agreement_rate','agreement_start','agreement_end']);
  const email=text(b.email,255);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return invalid();
  if(!Array.isArray(b.box_types)||b.box_types.length>100)return invalid();
  const boxes=[...new Set(b.box_types.map(positiveId))];
  const status=b.status===undefined?undefined:text(b.status,10);
  if(status!==undefined&&!['Activo','Inactivo'].includes(status))return invalid();
  const rate=text(b.agreement_rate??'',20,false),start=text(b.agreement_start??'',10,false),end=text(b.agreement_end??'',10,false);
  let agreement:{rate:number;start:string;end:string}|undefined;
  if(rate||start||end){
    const date=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
    if(!/^\d+(?:\.\d+)?$/.test(rate)||!date(start)||!date(end)||start>end)return invalid();
    const amount=Math.round(Number(rate));if(!Number.isSafeInteger(amount)||amount>2147483647)return invalid();
    agreement={rate:amount,start,end};
  }
  return {name:text(b.name_,255),nit:text(b.nit,20),email,phone:text(b.phone,20),
    whatsapp:text(b.whatapp_number,50),address:positiveId(b.address_id),uniform:bit(b.have_uniform),boxes,status,agreement};
}
export function addressInput(v:unknown) {
  const b=obj(v,['name','hno','society','area','landmark','pincode','latitude','longitude']);
  const pin=text(b.pincode,10,false)||'0';if(!/^\d{1,9}$/.test(pin))return invalid();
  return [text(b.name),text(b.hno),text(b.society),text(b.area,65535,false),text(b.landmark,65535,false),Number(pin),decimal(b.latitude),decimal(b.longitude)];
}
export function clientAddressInput(v:unknown) {
  const b=obj(v,['city_id','type','name','hno','society','area','landmark','pincode','latitude','longitude']);
  const optional=(key:string)=>text(b[key] ?? '',65535,false).trim();
  const type=optional('type') || 'Casa';
  if(!['Casa','Trabajo','Otro'].includes(type))return invalid();
  const hno=optional('hno'), society=optional('society'), pin=optional('pincode') || '0';
  if((!hno&&!society)||!/^\d{1,9}$/.test(pin))return invalid();
  return {city:positiveId(b.city_id),type,name:optional('name')||type,hno:hno||'-',society,
    area:optional('area'),landmark:optional('landmark'),pin:Number(pin),
    latitude:decimal(optional('latitude')),longitude:decimal(optional('longitude'))};
}
export function walletCreditInput(v:unknown):string {
  const b=obj(v,['amount']);
  const amount=typeof b.amount==='string'?b.amount:'';
  if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(amount)||Number(amount)<=0)return invalid();
  return amount;
}
@Injectable()
export class PartnersService {
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase){}
  private fail(e:unknown):never {
    if(e instanceof HttpException)throw e;
    if((e as {errno?:number})?.errno===1451)throw new ConflictException('El registro tiene dependencias');
    if((e as {errno?:number})?.errno===1452)throw new BadRequestException('Referencia inválida');
    throw new ServiceUnavailableException('No se pudo completar la operación');
  }
  async list(kind:'clients'|'allyAddresses'|'allies'|'boxes') {return (await this.db.select<Row>(Q[kind])).map(publicPartnerRow);}
  async clientAddresses(id:number){return (await this.db.select<Row>(Q.clientAddresses,[id])).map(publicPartnerRow);}
  async clientCities(){return (await this.db.select<Row>(Q.clientCities)).map(publicPartnerRow);}
  async saveClientAddress(uid:number,value:unknown,id?:number) {
    const a=clientAddressInput(value);
    try {await this.writer.transaction(async c=>{
      const clients=await c.execute('SELECT id FROM client WHERE id=? FOR UPDATE',[uid]) as Row[];
      if(!clients.length)throw new NotFoundException();
      const cities=await c.execute('SELECT city_name FROM city WHERE city_id=?',[a.city]) as Row[];
      if(!cities.length)throw new BadRequestException('Ciudad inválida');
      const values=[a.hno,a.society,a.area||cities[0]!.city_name,a.pin,a.landmark,a.type,a.name,a.city,a.latitude,a.longitude];
      if(id) {
        const rows=await c.execute("SELECT id FROM address WHERE id=? AND uid=? AND (type IS NULL OR type<>'Aliado') FOR UPDATE",[id,uid]) as Row[];
        if(!rows.length)throw new NotFoundException();
        await c.execute("UPDATE address SET hno=?,society=?,area=?,pincode=?,landmark=?,type=?,name=?,city_id=?,latitude=?,longitude=?,status=1 WHERE id=? AND uid=? AND (type IS NULL OR type<>'Aliado')",[...values,id,uid]);
      } else await c.execute('INSERT INTO address(hno,society,area,pincode,landmark,type,name,city_id,latitude,longitude,status,uid) VALUES (?,?,?,?,?,?,?,?,?,?,1,?)',[...values,uid]);
    });return {ok:true};}catch(e){return this.fail(e);}
  }
  async boxes(id:number){return (await this.db.select<Row>(Q.allyBoxes,[id])).map(publicPartnerRow);}
  async options(){const [addresses,boxes]=await Promise.all([this.db.select<Row>(Q.allyAddressOptions),this.db.select<Row>(Q.boxOptions)]);return {addresses:addresses.map(publicPartnerRow),boxes:boxes.map(publicPartnerRow)};}
  async clientStatus(id:number,active:number) {
    try {await this.writer.transaction(async c=>{
      const rows=await c.execute('SELECT id FROM client WHERE id=? FOR UPDATE',[id]) as Row[];
      if(!rows.length)throw new NotFoundException();
      await c.execute('UPDATE client SET status=? WHERE id=?',[active,id]);
    });return {ok:true};}catch(e){return this.fail(e);}
  }
  async creditWallet(id:number,value:unknown,actor:number) {
    const amount=walletCreditInput(value);
    positiveId(actor);
    try {await this.writer.transaction(async c=>{
      const rows=await c.execute('SELECT id FROM client WHERE id=? FOR UPDATE',[id]) as Row[];
      if(!rows.length)throw new NotFoundException();
      // PHP stores the balance in client.wallet and increments it in place.
      await c.execute('UPDATE client SET wallet=wallet+? WHERE id=?',[amount,id]);
    });return {ok:true};}catch(e){return this.fail(e);}
  }
  async deleteClient(id:number){
    try {await this.writer.transaction(async c=>{
      const rows=await c.execute('SELECT id,user_id,wallet FROM client WHERE id=? FOR UPDATE',[id]) as Row[];
      if(!rows.length)throw new NotFoundException();
      const client=rows[0]!;
      if(Number(client.user_id??0)!==0||Number(client.wallet??0)!==0)
        throw new ConflictException('Cliente vinculado o con saldo');
      // PHP deletes the client row. Preserve accounts and historical references.
      const dependencies=[
        'SELECT id FROM address WHERE uid=? LIMIT 1 FOR UPDATE',
        'SELECT id FROM orders WHERE uid=? LIMIT 1 FOR UPDATE',
        'SELECT id FROM feedback WHERE uid=? LIMIT 1 FOR UPDATE',
        'SELECT id FROM rate_order WHERE uid=? LIMIT 1 FOR UPDATE',
        'SELECT id FROM uread WHERE uid=? LIMIT 1 FOR UPDATE'
      ];
      for(const sql of dependencies)if((await c.execute(sql,[id]) as Row[]).length)
        throw new ConflictException('Cliente con registros vinculados');
      await c.execute('DELETE FROM client WHERE id=?',[id]);
    });return {ok:true};}catch(e){return this.fail(e);}
  }
  async saveAddress(value:unknown,id?:number) {
    const a=addressInput(value);
    try {await this.writer.transaction(async c=>{
      if(id) {
        const rows=await c.execute("SELECT id FROM address WHERE id=? AND (type='Aliado' OR uid=0) FOR UPDATE",[id]) as Row[];
        if(!rows.length)throw new NotFoundException();
        await c.execute("UPDATE address SET name=?,hno=?,society=?,area=?,landmark=?,pincode=?,latitude=?,longitude=?,status=1,type='Aliado' WHERE id=? AND (type='Aliado' OR uid=0)",[...a,id]);
      } else await c.execute("INSERT INTO address(name,hno,society,area,landmark,pincode,latitude,longitude,uid,type,status) VALUES (?,?,?,?,?,?,?,?,0,'Aliado',1)",a);
    });return {ok:true};}catch(e){return this.fail(e);}
  }
  async deleteAddress(id:number) {
    try {await this.writer.transaction(async c=>{
      const rows=await c.execute("SELECT id FROM address WHERE id=? AND type='Aliado' FOR UPDATE",[id]) as Row[];
      if(!rows.length)throw new NotFoundException();
      const used=await c.execute('SELECT id FROM ally WHERE address_id=? LIMIT 1',[id]) as Row[];
      if(used.length)throw new ConflictException('Dirección en uso');
      await c.execute("DELETE FROM address WHERE id=? AND type='Aliado'",[id]);
    });return {ok:true};}catch(e){return this.fail(e);}
  }
  async saveAlly(value:unknown,id?:number) {
    const b=allyInput(value);
    try {await this.writer.transaction(async c=>{
      const addresses=await c.execute("SELECT id FROM address WHERE id=? AND (type='Aliado' OR uid=0) FOR UPDATE",[b.address]) as Row[];
      if(!addresses.length)throw new BadRequestException('Dirección inválida');
      let allyId=id;
      if(id) {
        const rows=await c.execute('SELECT id FROM ally WHERE id=? FOR UPDATE',[id]) as Row[];
        if(!rows.length)throw new NotFoundException();
        await c.execute('UPDATE ally SET name_=?,nit=?,email=?,phone=?,whatapp_number=?,address_id=?,status=COALESCE(?,status),updated_at=NOW() WHERE id=?',
          [b.name,b.nit,b.email,b.phone,b.whatsapp,b.address,b.status??null,id]);
      } else {
        const result=await c.execute("INSERT INTO ally(name_,nit,email,phone,whatapp_number,address_id,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,NOW(),NOW())",
          [b.name,b.nit,b.email,b.phone,b.whatsapp,b.address,b.status??'Activo']) as {insertId:number|bigint};
        allyId=Number(result.insertId);
      }
      const uniform=await c.execute('SELECT id FROM delivery_boy_uniform WHERE ally_id=? FOR UPDATE',[allyId]) as Row[];
      if(uniform.length)await c.execute('UPDATE delivery_boy_uniform SET have_uniform=?,updated_at=NOW() WHERE ally_id=?',[b.uniform,allyId]);
      else await c.execute("INSERT INTO delivery_boy_uniform(ally_id,have_uniform,status,created_at,updated_at) VALUES (?,?,'Activo',NOW(),NOW())",[allyId,b.uniform]);
      for(const box of b.boxes) {
        const rows=await c.execute("SELECT delivery_box_type_id FROM delivery_box_type WHERE delivery_box_type_id=? AND status='Activo' AND EXISTS (SELECT 1 FROM delivery_box d WHERE d.delivery_box_type=delivery_box_type.delivery_box_type_id AND d.catimg IS NOT NULL AND d.catimg<>'')",[box]) as Row[];
        if(!rows.length)throw new BadRequestException('Tipo de caja inválido');
      }
      await c.execute('DELETE FROM type_box_ally WHERE ally_id=?',[allyId]);
      for(const box of b.boxes)await c.execute("INSERT INTO type_box_ally(ally_id,delivery_box_type_id,status,created_at,updated_at) VALUES (?,?,'Activo',NOW(),NOW())",[allyId,box]);
      if(b.agreement){
        const latest=await c.execute('SELECT id FROM ally_rates WHERE ally_id=? ORDER BY id DESC LIMIT 1 FOR UPDATE',[allyId]) as Row[];
        const {rate,start,end}=b.agreement;
        const values=[rate,start+' 00:00:00',end+' 23:59:59'];
        if(latest.length)await c.execute('UPDATE ally_rates SET rate=?,registed_date=?,expirted_date=? WHERE id=?',[...values,latest[0]!.id]);
        else await c.execute('INSERT INTO ally_rates(rate,registed_date,expirted_date,ally_id) VALUES (?,?,?,?)',[...values,allyId]);
      }
    });return {ok:true};}catch(e){return this.fail(e);}
  }
  async deactivate(kind:'ally'|'box',id:number) {
    try {await this.writer.transaction(async c=>{
      const select=kind==='ally'?'SELECT id FROM ally WHERE id=? FOR UPDATE':'SELECT type_box_ally_id FROM type_box_ally WHERE type_box_ally_id=? FOR UPDATE';
      const rows=await c.execute(select,[id]) as Row[];if(!rows.length)throw new NotFoundException();
      await c.execute(kind==='ally'?"UPDATE ally SET status='Inactivo',updated_at=NOW() WHERE id=?":
        "UPDATE type_box_ally SET status='Inactivo',updated_at=NOW() WHERE type_box_ally_id=?",[id]);
    });return {ok:true};}catch(e){return this.fail(e);}
  }
}
