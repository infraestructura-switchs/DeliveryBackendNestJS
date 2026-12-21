import {BadRequestException} from '@nestjs/common';
import type {PoolConnection} from 'mariadb';
import {positiveId} from '../clients-allies/partners.service.js';
import {ORDER_QUERIES as Q} from './order-queries.js';
import {orderAddressLine} from './order-lines.js';
type Row=Record<string,unknown>;
export function parseOrderAddress(value:unknown) {
 if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException();
 const b=value as Row;
 if(Object.keys(b).some(k=>!['cityId','type','name','address','landmark'].includes(k))||
  !['Casa','Trabajo','Otro'].includes(String(b.type))||typeof b.name!=='string'||typeof b.address!=='string'||typeof b.landmark!=='string')throw new BadRequestException('Dirección inválida');
 const name=b.name.trim(),address=b.address.trim(),landmark=b.landmark.trim();
 if(name.length>80||address.length===0||address.length>500||landmark.length>120)throw new BadRequestException('Dirección inválida');
 return {cityId:positiveId(b.cityId),type:String(b.type),name:name||String(b.type),address,landmark};
}
export async function createOrderAddress(c:PoolConnection,uid:number,input:ReturnType<typeof parseOrderAddress>) {
 const query=async(sql:string,args:unknown[])=>await c.execute(sql,args) as Row[];
 const [client]=await query('SELECT id FROM client WHERE id=? AND status=1 FOR UPDATE',[uid]);
 const [city]=await query("SELECT city_id,city_name FROM city WHERE city_id=? AND status='Activo' LIMIT 1",[input.cityId]);
 const [settings]=await query(Q.orderFormSettings,[]);
 const allowed=String(settings?.order_city_ids??'').split(',').map(Number).filter(Boolean);
 if(!client||!city||(allowed.length&&!allowed.includes(input.cityId)))throw new BadRequestException('Cliente o ciudad inválidos');
 const result=await c.execute('INSERT INTO address (uid,city_id,hno,society,area,pincode,landmark,type,status,name,latitude,longitude) VALUES (?,?,?,?,?,0,?,?,1,?,0,0)',
  [uid,input.cityId,'-',input.address,String(city.city_name??''),input.landmark,input.type,input.name]) as {insertId:number|bigint};
 const id=Number(result.insertId);
 const rows=await query('SELECT id,uid,name,type,hno,society,area,landmark,pincode,city_id,latitude,longitude FROM address WHERE id=? AND uid=?',[id,uid]);
 const row=rows[0];if(!row)throw new BadRequestException('Dirección no disponible');
 return {...Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='bigint'?v.toString():v])),line:orderAddressLine(row)};
}
