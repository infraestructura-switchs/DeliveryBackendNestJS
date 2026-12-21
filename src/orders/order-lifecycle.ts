import {BadRequestException,ConflictException,NotFoundException} from '@nestjs/common';
import type {PoolConnection} from 'mariadb';
type Row=Record<string,unknown>;
const query=(c:PoolConnection,sql:string,args:unknown[]=[])=>c.execute(sql,args) as Promise<Row[]>;
const money=(n:number)=>Math.sign(n)*Math.round((Math.abs(n)+Number.EPSILON)*100)/100;
const cancelled=(s:unknown)=>['cancelled','canceled','cancel'].includes(String(s??'').trim().toLowerCase());
async function lockOrder(c:PoolConnection,id:number) {
 const [row]=await query(c,'SELECT * FROM orders WHERE id=? FOR UPDATE',[id]);
 if(!row)throw new NotFoundException();return row;
}
async function history(c:PoolConnection,id:number,actor:number,event:string,changes:Record<string,{from:string;to:string}>) {
 const [admin]=await query(c,'SELECT email username FROM users WHERE id=? AND rol_id>0 AND status=1 LIMIT 1',[actor]);
 if(!admin)throw new BadRequestException('Administrador inválido');
 await c.execute("INSERT INTO order_histories (order_id,event,actor_type,actor_id,actor_name,changes_json,note) VALUES (?,?,'admin',?,?,?,'')",
  [id,event,actor,String(admin.username??''),JSON.stringify(changes)]);
}
async function refreshStock(c:PoolConnection,id:number) {
 const [f]=await query(c,'SELECT COUNT(qty_on_hand) tracked,COUNT(*) total,COALESCE(MAX(qty_on_hand>0),0) available FROM product_variant WHERE product_id=? AND status=1',[id]);
 if(Number(f?.tracked)>0)await c.execute('UPDATE product SET stock=? WHERE id=?',[Number(f?.available)>0||Number(f?.total)>Number(f?.tracked)?1:0,id]);
}
export async function restoreStock(c:PoolConnection,id:number) {
 if((await query(c,"SELECT id FROM product_stock_move WHERE order_id=? AND reason='cancel' LIMIT 1",[id])).length)return;
 const sales=await query(c,"SELECT variant_id,product_id,qty_delta FROM product_stock_move WHERE order_id=? AND reason='sale' ORDER BY variant_id",[id]);
 const touched=new Set<number>();
 for(const sale of sales) {
  const delta=Math.abs(Number(sale.qty_delta));if(delta<1)continue;
  const result=await c.execute('UPDATE product_variant SET qty_on_hand=qty_on_hand+? WHERE id=? AND qty_on_hand IS NOT NULL',[delta,sale.variant_id]) as {affectedRows:number};
  if(result.affectedRows!==1)throw new ConflictException('Inventario pendiente de revisión');
  await c.execute("INSERT INTO product_stock_move (variant_id,product_id,order_id,qty_delta,reason,note) VALUES (?,?,?,?,'cancel','')",[sale.variant_id,sale.product_id,id,delta]);
  touched.add(Number(sale.product_id));
 }
 for(const product of touched)await refreshStock(c,product);
}
async function ledgerInsert(c:PoolConnection,data:{rider:unknown;order:unknown;recharge?:unknown;split:unknown;reversal?:unknown;type:string;direction:string;amount:unknown;affects:number;status:string;method?:unknown;note:string;actor:number;actorType?:'admin'|'rider'}) {
 await c.execute('INSERT INTO rider_ledger (rider_id,order_id,recharge_id,split_id,reversal_of,type,direction,amount,affects_balance,status,payment_method,note,created_by_type,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NOW())',
  [data.rider??0,data.order??null,data.recharge??null,data.split??null,data.reversal??null,data.type,data.direction,data.amount,data.affects,data.status,data.method??'',data.note,data.actorType??'admin',data.actor]);
}
async function reverseRow(c:PoolConnection,row:Row,actor:number,note:string,actorType:'admin'|'rider'='admin') {
 if(['reversed','waived'].includes(String(row.status)))return;
 await c.execute("UPDATE rider_ledger SET status='reversed' WHERE id=?",[row.id]);
 const posted=row.status==='posted'&&Number(row.affects_balance)===1;
 await ledgerInsert(c,{rider:row.rider_id,order:row.order_id,recharge:row.recharge_id,split:row.split_id,reversal:row.id,
  type:'reversal',direction:row.direction==='debit'?'credit':'debit',amount:row.amount,affects:posted?1:0,
  status:posted?'posted':'reversed',method:row.payment_method,note,actor,actorType});
}
async function active(c:PoolConnection,id:number,type:string) {
 return (await query(c,"SELECT * FROM rider_ledger WHERE order_id=? AND type=? AND status IN ('posted','pending') ORDER BY id DESC LIMIT 1",[id,type]))[0];
}
async function splitFor(c:PoolConnection,id:number,order:Row) {
 const [existing]=await query(c,'SELECT * FROM order_fee_splits WHERE order_id=? FOR UPDATE',[id]);
 if(existing)return existing;
 const [setting]=await query(c,'SELECT delivery_rider_pct,delivery_admin_pct FROM setting LIMIT 1');
 let rider=Math.max(0,money(Number(setting?.delivery_rider_pct??80))),admin=Math.max(0,money(Number(setting?.delivery_admin_pct??20)));
 const sum=money(rider+admin);if(sum<=0){rider=80;admin=20;}else if(Math.abs(sum-100)>.009){rider=money(rider*100/sum);admin=money(100-rider);}
 const fee=money(Number(order.base_value??0)),riderAmount=fee<=0?0:Math.min(fee,money(fee*rider/100)),adminAmount=fee<=0?0:money(fee-riderAmount);
 await c.execute("INSERT INTO order_fee_splits (order_id,rider_id,delivery_fee,rider_pct,admin_pct,rider_amount,admin_amount,split_status,created_at) VALUES (?,?,?,?,?,?,?,'open',NOW())",
  [id,Number(order.rid)>0?order.rid:null,fee,rider,admin,riderAmount,adminAmount]);
 return (await query(c,'SELECT * FROM order_fee_splits WHERE order_id=?',[id]))[0]!;
}
async function commitRiderFee(c:PoolConnection,id:number,order:Row,rider:number,actor:number,actorType:'admin'|'rider'='admin') {
 const split=await splitFor(c,id,order);if(split.split_status==='reversed')return;
 const fee=money(Number(split.rider_amount??0));
 if(fee>0){
  const prior=await active(c,id,'delivery_rider_fee');
  if(prior&&Number(prior.rider_id)!==rider)await reverseRow(c,prior,actor,'Cambio de repartidor');
  if(!prior||Number(prior.rider_id)!==rider){
   const [balance]=await query(c,"SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount WHEN direction='debit' THEN -amount ELSE 0 END),0) bal FROM rider_ledger WHERE rider_id=? AND affects_balance=1 AND status='posted'",[rider]);
   await ledgerInsert(c,{rider,order:id,split:split.id,type:'delivery_rider_fee',direction:'debit',amount:fee,affects:1,
    status:money(Number(balance?.bal??0))+.001>=fee?'posted':'pending',note:'Domicilio '+String(split.rider_pct)+'%',actor,actorType});
  }
 }
 await c.execute('UPDATE order_fee_splits SET rider_id=? WHERE order_id=?',[rider,id]);
}
export async function completeLedger(c:PoolConnection,id:number,order:Row,actor:number,actorType:'admin'|'rider'='admin') {
 const rider=Number(order.rid??0);
 if(rider>0&&!await active(c,id,'delivery_rider_fee'))await commitRiderFee(c,id,order,rider,actor,actorType);
 const split=await splitFor(c,id,order);if(split.split_status==='reversed')return;
 const method=order.collected_p_method??order.p_method??'',received=order.collected_amount,change=order.change_amount;
 await c.execute("UPDATE order_fee_splits SET split_status='collected',collected_at=NOW(),collected_p_method=COALESCE(NULLIF(?,''),collected_p_method),collected_amount=COALESCE(?,collected_amount),change_amount=COALESCE(?,change_amount) WHERE order_id=?",[method,received??null,change??null,id]);
 if(received!=null&&Number(received)>0&&!await active(c,id,'collection'))await ledgerInsert(c,{rider:split.rider_id,order:id,split:split.id,type:'collection',direction:'credit',amount:money(Number(received)),affects:0,status:'posted',method,note:Number(change)>0?'Cambio '+money(Number(change)).toFixed(2):'Cobro del pedido',actor,actorType});
 if(Number(split.admin_amount)>0&&!await active(c,id,'delivery_admin_share'))await ledgerInsert(c,{rider:split.rider_id,order:id,split:split.id,type:'delivery_admin_share',direction:'credit',amount:split.admin_amount,affects:0,status:'posted',method,note:'Admin '+String(split.admin_pct)+'% domicilio',actor,actorType});
}
export async function reverseLedger(c:PoolConnection,id:number,actor:number,actorType:'admin'|'rider'='admin') {
 const rows=await query(c,"SELECT * FROM rider_ledger WHERE order_id=? AND status IN ('posted','pending') ORDER BY id FOR UPDATE",[id]);
 for(const row of rows)await reverseRow(c,row,actor,'Pedido cancelado',actorType);
 await c.execute("UPDATE order_fee_splits SET split_status='reversed',reversed_at=NOW() WHERE order_id=?",[id]);
}
export async function changeOrderStatus(c:PoolConnection,id:number,status:string,actor:number) {
 if(!['pending','asignado','processing','completed','cancelled'].includes(status))throw new BadRequestException();
 const row=await lockOrder(c,id),before=String(row.status??'').toLowerCase();
 if(before===status)return;
 // Reopening a terminal order has no compensating stock or ledger operation in PHP.
 if(cancelled(before)||(before==='completed'&&status!=='cancelled'))throw new ConflictException('Pedido cerrado');
 const label=status==='asignado'?'Asignado':status;
 await c.execute('UPDATE orders SET status=? WHERE id=?',[label,id]);
 await history(c,id,actor,'status',{status:{from:String(row.status??''),to:label}});
 if(status==='cancelled'){await restoreStock(c,id);await reverseLedger(c,id,actor);}
 if(status==='completed')await completeLedger(c,id,row,actor);
}
export async function assignOrder(c:PoolConnection,id:number,rider:number,actor:number) {
 const row=await lockOrder(c,id);
 if(String(row.button_status)==='1'||cancelled(row.status)||String(row.status).toLowerCase()==='completed')throw new ConflictException('Pedido no asignable');
 const [r]=await query(c,"SELECT id FROM rider WHERE id=? AND status=1 AND a_status=1 AND EXISTS (SELECT 1 FROM rider_compliance_profiles rcp WHERE rcp.rider_id=rider.id AND rcp.status='approved') FOR UPDATE",[rider]);
 if(!r)throw new BadRequestException('Repartidor no disponible');
 const [settings]=await query(c,'SELECT rider_max_open_orders FROM setting LIMIT 1');
 const [exception]=await query(c,'SELECT allowed_max FROM rider_order_cap_exceptions WHERE rider_id=? AND revoked_at IS NULL AND expires_at>NOW() ORDER BY id DESC LIMIT 1',[rider]);
 const [count]=await query(c,"SELECT COUNT(*) current_count FROM orders WHERE rid=? AND LOWER(status) NOT IN ('completed','cancelled')",[rider]);
 const max=Math.max(1,Number(settings?.rider_max_open_orders??3),Number(exception?.allowed_max??0));
 const current=Number(count?.current_count??0)-(Number(row.rid)===rider?1:0);
 if(current>=max)throw new ConflictException('Repartidor en tope');
 await c.execute("UPDATE orders SET rid=?,status='Asignado' WHERE id=?",[rider,id]);
 await history(c,id,actor,'assigned',{rid:{from:String(row.rid??''),to:String(rider)},status:{from:String(row.status??''),to:'Asignado'}});
 await commitRiderFee(c,id,row,rider,actor);
}
