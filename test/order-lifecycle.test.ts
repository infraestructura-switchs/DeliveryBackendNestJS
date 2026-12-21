import test from 'node:test';
import assert from 'node:assert/strict';
import type {PoolConnection} from 'mariadb';
import {changeOrderStatus,assignOrder} from '../src/orders/order-lifecycle.js';

function connection(respond:(sql:string,args:unknown[])=>unknown) {
 const calls:{sql:string;args:unknown[]}[]=[];
 const c={execute:async(sql:string,args:unknown[]=[])=>{calls.push({sql,args});return respond(sql,args);}};
 return {c:c as unknown as PoolConnection,calls};
}
for(const status of ['pending','completed'])test(`cancelación de ${status} restituye ventas y revierte asientos`,async()=>{
 const {c,calls}=connection(sql=>{
  if(sql.startsWith('SELECT * FROM orders'))return [{id:7,status}];
  if(sql.startsWith('SELECT email username FROM users'))return [{username:'QA'}];
  if(sql.includes("reason='cancel'"))return [];
  if(sql.includes("reason='sale'"))return [{variant_id:2,product_id:3,qty_delta:-2}];
  if(sql.startsWith('UPDATE product_variant'))return {affectedRows:1};
  if(sql.startsWith('SELECT COUNT(qty_on_hand)'))return [{tracked:1,total:1,available:1}];
  if(sql.startsWith('SELECT * FROM rider_ledger'))return [{id:4,rider_id:5,order_id:7,split_id:6,status:'posted',affects_balance:1,direction:'debit',amount:2}];
  return {affectedRows:1};
 });
 await changeOrderStatus(c,7,'cancelled',1);
 assert.ok(calls.some(x=>x.sql.includes("'cancel'")&&x.args.includes(2)));
 assert.ok(calls.some(x=>x.sql.startsWith('UPDATE rider_ledger')));
 assert.ok(calls.some(x=>x.sql.startsWith('INSERT INTO rider_ledger')&&x.args.includes('reversal')));
 assert.ok(calls.some(x=>x.sql.includes("split_status='reversed'")));
});
test('pedidos cerrados no se reabren y cupo impide asignaciones',async()=>{
 const closed=connection(()=>[{id:7,status:'cancelled'}]);
 await assert.rejects(()=>changeOrderStatus(closed.c,7,'pending',1));
 const full=connection(sql=>{
  if(sql.startsWith('SELECT * FROM orders'))return [{id:7,status:'pending',rid:0}];
  if(sql.startsWith('SELECT id FROM rider'))return [{id:2}];
  if(sql.includes('rider_max_open_orders'))return [{rider_max_open_orders:3}];
  if(sql.includes('allowed_max'))return [];
  if(sql.includes('current_count'))return [{current_count:3}];
  return [];
 });
 await assert.rejects(()=>assignOrder(full.c,7,2,1));
 assert.ok(!full.calls.some(x=>x.sql.startsWith('UPDATE')));
});
