import {BadRequestException,ConflictException} from '@nestjs/common';
import type {PoolConnection} from 'mariadb';
import {randomBytes} from 'node:crypto';
import {resolveOrderLine,planOrderStock,orderAddressLine,type CatalogVariant,type OrderLineInput} from './order-lines.js';
import {calculateOrderQuote} from './order-quote-data.js';
import {ORDER_QUERIES as Q} from './order-queries.js';

type Row=Record<string,unknown>;
export type CreateOrderInput={clientId:number;addressId:number;paymentId:number;areaId?:number;date:string;time:string;timing:'immediate'|'on_delivery';tax:number;delivery:number;lines:OrderLineInput[]};
export function validOrderDateTime(date:string,time:string) {
 const d=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date),t=/^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time);
 if(!d||!t)return false;
 const y=Number(d[1]),m=Number(d[2]),day=Number(d[3]);
 const parsed=new Date(Date.UTC(y,m-1,day));
 return y>=1000&&parsed.getUTCFullYear()===y&&parsed.getUTCMonth()===m-1&&parsed.getUTCDate()===day&&Number(t[1])<24&&Number(t[2])<60&&Number(t[3]??0)<60;
}
export async function createOrderTransaction(c:PoolConnection,input:CreateOrderInput,actor:{id:number;name:string;kind?:'admin'|'client'}, pricing?: (c:PoolConnection,lines:{productId:number;variantId:number;unitPrice:number;quantity:number;amount:number}[],delivery:number)=>Promise<{total:number;tax:number;couponId:number;couponAmount:number}>) {
 const query=async(sql:string,args:unknown[])=>await c.execute(sql,args) as Row[];
 if(!input.lines.length||!Number.isFinite(input.tax)||!Number.isFinite(input.delivery)||
   !['immediate','on_delivery'].includes(input.timing)||!validOrderDateTime(input.date,input.time)||
   [input.tax,input.delivery].some(n=>Math.abs(n*100-Math.round(n*100))>0.00001))throw new BadRequestException('Datos inválidos');
 const [client]=await query('SELECT id FROM client WHERE id=? AND status=1 FOR UPDATE',[input.clientId]);
 const [address]=await query("SELECT * FROM address WHERE id=? AND uid=? AND (type IS NULL OR type<>'Aliado') FOR UPDATE",[input.addressId,input.clientId]);
 const [payment]=await query('SELECT id FROM payment_list WHERE id=? AND status=1',[input.paymentId]);
 if(!client||!address||!payment||!Number(address.city_id))throw new BadRequestException('Cliente, dirección o pago inválido');
 const addressLine=orderAddressLine(address);
 if(!addressLine)throw new BadRequestException('Dirección inválida');
 const [settings]=await query(Q.orderFormSettings,[]);
 const allowed=String(settings?.order_city_ids??'').split(',').map(Number).filter(Boolean);
 if(allowed.length&&!allowed.includes(Number(address.city_id)))throw new BadRequestException('Ciudad no permitida');
 const cityId=Number(address.city_id),firstProduct=input.lines[0]!.productId;
 const {quote,areaValid}=await calculateOrderQuote(query,{cityId,productId:firstProduct,areaId:input.areaId??0,
  address:addressLine,latitude:address.latitude,longitude:address.longitude});
 if(!areaValid)throw new BadRequestException('Área inválida');
 if(pricing&&quote.fee===null)throw new BadRequestException('Delivery unavailable');
 const delivery=quote.fee===null?input.delivery:Number(quote.fee);
 const stock=new Map<number,number|null>(), products=new Map<number,Row>(), lines:({productId:number;name:string;category:unknown}&NonNullable<ReturnType<typeof resolveOrderLine>>)[]=[];
 // Lock products in stable order to reduce deadlocks between simultaneous orders.
 for(const id of [...new Set(input.lines.map(l=>l.productId))].sort((a,b)=>a-b)){
  const [p]=await query('SELECT id,pname,pprice,pgms,cid FROM product WHERE id=? AND status=1 FOR UPDATE',[id]);
  if(!p)throw new BadRequestException('Producto inválido');
  products.set(id,p);
 }
 for(const line of input.lines){
  const p=products.get(line.productId)!;
  const rows=await query('SELECT id,label,price,qty_on_hand FROM product_variant WHERE product_id=? AND status=1 ORDER BY sort_order,id FOR UPDATE',[line.productId]);
  const variants:CatalogVariant[]=rows.map(r=>({id:Number(r.id),label:String(r.label),price:Number(r.price),qty_on_hand:r.qty_on_hand===null?null:Number(r.qty_on_hand)}));
  if(!variants.length){
   const labels=String(p.pgms??'').split('$;'),prices=String(p.pprice??'').split('$;');
   for(let i=0;i<Math.max(labels.length,prices.length);i++) if(labels[i]||prices[i])
    variants.push({id:0,label:(labels[i]??'').trim(),price:Number(prices[i]??0),qty_on_hand:null});
  }
  for(const v of variants)stock.set(v.id,v.qty_on_hand);
  const resolved=resolveOrderLine(line,variants);
  if(pricing&&(!resolved||resolved.variantLabel!==line.variant.trim()))throw new BadRequestException('Presentación inválida');
  if(!resolved)throw new BadRequestException('Presentación inválida');
  lines.push({...resolved,productId:line.productId,name:String(p.pname),category:p.cid});
 }
 const plan=planOrderStock(lines,stock);
 if(!plan)throw new ConflictException('No hay stock suficiente');
 const calculated=pricing?await pricing(c,lines,delivery):undefined;
 const total=calculated?.total??Math.round((lines.reduce((sum,l)=>sum+l.amount,0)+input.tax+delivery)*100)/100;
 const oid='#'+Date.now().toString(16)+randomBytes(3).toString('hex');
 const immediate=input.timing==='immediate';
 const result=await c.execute('INSERT INTO orders (oid,uid,ddate,timesloat,order_date,status,total,p_method,address,tax,address_id,city_id,latitude,longitude,base_value,payment_timing,payment_status,paid_at,coupon_id,cou_amt,wal_amt) VALUES (?,?,?,?,CURDATE(),?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)',
 [oid,input.clientId,input.date,input.time,'pending',total,String(input.paymentId),addressLine,calculated?.tax??input.tax,input.addressId,address.city_id,address.latitude??0,address.longitude??0,delivery,input.timing,immediate?'paid':'pending',immediate?new Date():null,calculated?.couponId??0,calculated?.couponAmount??0]) as {insertId:bigint|number};
 const id=Number(result.insertId);
 const [currency]=await query('SELECT id FROM currencies WHERE id=(SELECT currency_id FROM setting LIMIT 1) LIMIT 1',[]);
 const fallbackCurrency=currency??(await query('SELECT id FROM currencies ORDER BY id ASC LIMIT 1',[]))[0];
 if(Number(fallbackCurrency?.id)>0)await c.execute('UPDATE orders SET currency_id=? WHERE id=?',[fallbackCurrency!.id,id]);
 for(const [i,l] of lines.entries()) await c.execute('INSERT INTO order_products (order_id,product_id,product_name,variant_label,quantity,unit_price,amount,category_id,sort_order) VALUES (?,?,?,?,?,?,?,?,?)',
 [id,l.productId,l.name,l.variantLabel,l.quantity,l.unitPrice,l.amount,l.category??null,i]);
 for(const change of plan){
  const l=lines.find(x=>x.variantId===change.variantId)!;
  const updated=await c.execute('UPDATE product_variant SET qty_on_hand=qty_on_hand+? WHERE id=? AND qty_on_hand IS NOT NULL AND qty_on_hand+?>=0',[change.delta,change.variantId,change.delta]) as {affectedRows:number};
  if(updated.affectedRows!==1)throw new ConflictException('No hay stock suficiente');
  await c.execute("INSERT INTO product_stock_move (variant_id,product_id,order_id,qty_delta,reason,note) VALUES (?,?,?,?,'sale','')",[change.variantId,l.productId,id,change.delta]);
 }
 for(const productId of new Set(plan.map(p=>lines.find(l=>l.variantId===p.variantId)!.productId))){
  const [flags]=await query('SELECT COUNT(qty_on_hand) tracked,COUNT(*) total,COALESCE(MAX(qty_on_hand>0),0) available FROM product_variant WHERE product_id=? AND status=1',[productId]);
  if(Number(flags?.tracked)>0)await c.execute('UPDATE product SET stock=? WHERE id=?',[Number(flags?.available)>0||Number(flags?.total)>Number(flags?.tracked)?1:0,productId]);
 }
 const [admin]=actor.name?[]:await query('SELECT username FROM admin WHERE id=? LIMIT 1',[actor.id]);
 if(!actor.name&&!admin)throw new BadRequestException('Administrador inválido');
  await c.execute("INSERT INTO order_histories (order_id,event,actor_type,actor_id,actor_name,changes_json,note) VALUES (?,'created',?,?,?,?,'')",
    [id,actor.kind??'admin',actor.id,actor.name||String(admin?.username??''),JSON.stringify({status:{from:'',to:'pending'},total:{from:'',to: String(total)}})]);
 // PHP creates an open fee split even before a rider is assigned.
 const [commission]=await query('SELECT delivery_rider_pct,delivery_admin_pct FROM setting LIMIT 1',[]);
 const money=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
 let riderPct=Math.max(0,money(Number(commission?.delivery_rider_pct??80)));
 let adminPct=Math.max(0,money(Number(commission?.delivery_admin_pct??20)));
 const sum=money(riderPct+adminPct);
 if(sum<=0){riderPct=80;adminPct=20;}
 else if(Math.abs(sum-100)>0.009){riderPct=money(riderPct*100/sum);adminPct=money(100-riderPct);}
 const fee=money(delivery),riderAmount=fee<=0?0:Math.min(fee,money(fee*riderPct/100));
 const adminAmount=fee<=0?0:money(fee-riderAmount);
 await c.execute("INSERT INTO order_fee_splits (order_id,rider_id,delivery_fee,rider_pct,admin_pct,rider_amount,admin_amount,split_status,created_at) VALUES (?,NULL,?,?,?,?,?,'open',NOW())",
 [id,fee,riderPct,adminPct,riderAmount,adminAmount]);
 return {id,oid,total};
}
