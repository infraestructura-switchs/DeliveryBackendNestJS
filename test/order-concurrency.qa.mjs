import process from 'node:process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root=path.resolve('ADMIN DELIVERY/DeliveryAdminBackend');
const require=createRequire(path.join(root,'ADMIN DELIVERY/DeliveryAdminBackend/package.json'));
const {createConnection}=require('mariadb');
const env=Object.fromEntries(readFileSync('LOCAL-INFRA/.local/develop-test/qa.env','utf8').split(/\r?\n/).filter(x=>x.includes('=')).map(x=>[x.slice(0,x.indexOf('=')),x.slice(x.indexOf('=')+1).replace(/^"|"$/g,'')]));
if(env.DB_HOST!=='127.0.0.1'||env.DB_PORT!=='3339'||env.DB_NAME!=='delivery_qa') throw Error('Unsafe database');
const config={host:env.DB_HOST,port:3339,database:env.DB_NAME,user:env.DB_WRITE_USER,password:readFileSync(env.DB_WRITE_PASSWORD_FILE,'utf8').trim()};
const c=await createConnection(config);
try {
await c.beginTransaction();
 const {createOrderTransaction}=await import(pathToFileURL(path.join(root,'dist/orders/order-create-transaction.js')).href);
 const add=async(sql,args)=>Number((await c.execute(sql,args)).insertId);
 const doc=await add('INSERT INTO identification_documents (code,name) VALUES (?,?)',['QA_ORDER','QA order']);
 const cat=await add('INSERT INTO category (catname,catimg) VALUES (?,?)',['QA order','']);
 const sub=await add('INSERT INTO subcategory (cat_id,name,img) VALUES (?,?,?)',[cat,'QA order','']);
 const city=await add("INSERT INTO city (city_code,city_name,status) VALUES (?,?,'Activo')",[999999,'QA order']);
 const uid=await add('INSERT INTO client (name,imei,email,ccode,mobile,rdate,identification_document_id,identification_number,status) VALUES (?,?,?,?,?,CURDATE(),?,?,1)',['QA order','synthetic','qa-orders@example.invalid','+57','0000000000',doc,'QA']);
 const aid=await add('INSERT INTO address (uid,hno,society,area,pincode,type,name,latitude,longitude,city_id) VALUES (?,?,?,?,?,?,?,?,?,?)',[uid,'1','QA','Test','00000','home','QA',0,0,city]);
 const {createOrderAddress,parseOrderAddress}=await import(pathToFileURL(path.join(root,'dist/orders/order-address-create.js')).href);
 const saved=await createOrderAddress(c,uid,parseOrderAddress({cityId:city,type:'Casa',name:'',address:'QA street',landmark:'QA landmark'}));
 if(Number(saved.uid)!==uid||saved.name!=='Casa'||!saved.line.includes('QA street'))throw Error('Dirección guardada incorrecta');
 let addressDenied=false;
 try {await createOrderAddress(c,uid+999999,parseOrderAddress({cityId:city,type:'Casa',name:'QA',address:'QA street',landmark:''}));}
 catch(e){addressDenied=e.getStatus?.()===400;}
 if(!addressDenied)throw Error('Cliente inválido aceptado');
 const allyAddress=await add('INSERT INTO address (uid,hno,society,area,pincode,type,name,latitude,longitude,city_id) VALUES (?,?,?,?,?,?,?,?,?,?)',[uid,'1','QA','Test','00000','Aliado','QA ally',0,0,city]);
 const {ORDER_QUERIES}=await import(pathToFileURL(path.join(root,'dist/orders/order-queries.js')).href);
 const addresses=await c.query(ORDER_QUERIES.orderClientAddresses,[uid]);
 if(!addresses.some(r=>Number(r.id)===aid)||addresses.some(r=>Number(r.id)===allyAddress))throw Error('Filtro de direcciones incorrecto');
 const pay=await add('INSERT INTO payment_list (img,title,cred_title,cred_value,status) VALUES (?,?,?,?,1)',['','QA','','']);
 const ally=await add('INSERT INTO ally (name_,nit,email,whatapp_number,phone,address_id) VALUES (?,?,?,?,?,?)',['QA order','999999','qa@example.invalid','','',aid]);
 const prod=await add('INSERT INTO product (pname,sname,cid,sid,psdesc,pgms,pprice,status,stock,pimg,date,popular,allyid) VALUES (?,?,?,?,?,?,?,1,1,?,CURDATE(),0,?)',['QA product','QA',cat,sub,'','A','2.50','',ally]);
 await add('INSERT INTO product_variant (product_id,label,price,qty_on_hand,sort_order,status) VALUES (?,?,?, ?,0,1)',[prod,'A',2.5,5]);
 const a={id:aid,uid},p={id:pay},variants=[{product_id:prod,label:'A'},{product_id:prod,label:'A'}];

await c.execute("INSERT INTO rate_city (base_value,additional,start_date,end_date,city_id,status) VALUES (10000,0,'2000-01-01','2099-12-31',?,'Activo')",[city]);
await c.execute('UPDATE product_variant SET qty_on_hand=2 WHERE product_id=?',[prod]);
await c.execute('UPDATE product SET stock=2 WHERE id=?',[prod]);
  const roleId=await add('INSERT INTO rol (name_,status) VALUES (?,?)',['QA orders','Activo']);
  const actorId=await add('INSERT INTO admin (username,password,rol_id,status) VALUES (?,?,?,1)',['QA orders','!disabled!',roleId]);
await c.execute("UPDATE admin SET username=?,rol_id=1,status=1 WHERE id=?",['closure-'+actorId+'@example.invalid',actorId]);
const staffUser=await c.execute("INSERT INTO users (name,email,password,rol_id,status,identification_document_id,identification_number) SELECT username,username,password,rol_id,status,?,username FROM admin WHERE id=?",[doc,actorId]);
await c.commit();
const [mode]=await c.query('SELECT @@SESSION.sql_mode AS mode');
assert.match(mode.mode,/STRICT_(?:ALL|TRANS)_TABLES/);
await assert.rejects(
 c.execute('INSERT INTO product (pname,pimg,prel,sname,cid,sid,psdesc,pgms,pprice,date,status,stock,discount,popular) VALUES (?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP,?,?,?,?)',
  ['Synthetic CSV','','','Synthetic',cat,sub,'','Unit','10','Activo',1,0,0]),
 error=>error.errno===1364 && String(error.message).includes('allyid'),
);
const {SecurityUsersService}=await import(pathToFileURL(path.join(root,'dist/system-admin/security-users.service.js')).href);
const writer={transaction:async operation=>{
 await c.beginTransaction();
 try {const value=await operation(c);await c.commit();return value;}
 catch(error){await c.rollback();throw error;}
}};
const security=new SecurityUsersService({},writer);
const staffId=String(staffUser.insertId);
const profile={name:'Synthetic staff',email:'closure-updated-'+actorId+'@example.invalid',phone_code:'57',phone_number:'3000000000',status:1,document_id:String(doc),document_number:'90000001'};
await security.updateIdentity(staffId,profile,actorId);
await assert.rejects(security.updateIdentity(staffId,{...profile,status:0},actorId));
const password=randomBytes(24).toString('base64url');
await security.updatePassword(staffId,{password,confirm:password},actorId);
const [bridge]=await c.query('SELECT a.username,a.password AS legacy_password,u.email,u.password FROM admin a JOIN users u ON u.id=? WHERE a.id=?',[staffId,actorId]);
assert.equal(bridge.username,bridge.email);
assert.equal(bridge.legacy_password,bridge.password);
const input={clientId:Number(a.uid),addressId:Number(a.id),paymentId:Number(p.id),date:'2030-01-01',time:'12:00',timing:'on_delivery',tax:0,delivery:0,lines:variants.map(v=>({productId:Number(v.product_id),variant:v.label,quantity:1}))};
const actor={id:1,name:"QA"};
input.lines=[{productId:prod,variant:variants[0].label,quantity:2}];
const connections=await Promise.all([createConnection(config),createConnection(config)]);
try {
 const results=await Promise.allSettled(connections.map(async conn=>{
  await conn.beginTransaction();
  try {const result=await createOrderTransaction(conn,input,actor);await conn.commit();return result;}
  catch(e){await conn.rollback();throw e;}
 }));
 const success=results.filter(x=>x.status==='fulfilled');
 assert.equal(success.length,1);
 const [stock]=await c.query('SELECT qty_on_hand FROM product_variant WHERE product_id=?',[prod]);
 assert.equal(Number(stock.qty_on_hand),0);
 const {changeOrderStatus}=await import(pathToFileURL(path.join(root,'dist/orders/order-lifecycle.js')).href);
 const id=success[0].value.id;
 const cancels=await Promise.allSettled(connections.map(async conn=>{
  await conn.beginTransaction();
  try {await changeOrderStatus(conn,id,'cancelled',Number(staffUser.insertId));await conn.commit();}
  catch(e){await conn.rollback();throw e;}
 }));
 const [restored]=await c.query('SELECT qty_on_hand FROM product_variant WHERE product_id=?',[prod]);
 assert.equal(Number(restored.qty_on_hand),2);
 await c.beginTransaction();
 try {
   const rider=await add('INSERT INTO rider (name,mobile,email,aid,address,status,a_status,identification_document_id,identification_number) VALUES (?,?,?,?,?,1,1,?,?)',['QA rider','0000000000','qa@example.invalid',0,'QA',doc,'QA']);
   await add("INSERT INTO rider_compliance_profiles (rider_id,status) VALUES (?,'approved')",[rider]);
  const {assignOrder}=await import(pathToFileURL(path.join(root,'dist/orders/order-lifecycle.js')).href);
  const order=await createOrderTransaction(c,input,actor);
  await assignOrder(c,order.id,rider,Number(staffUser.insertId));
  await changeOrderStatus(c,order.id,'completed',Number(staffUser.insertId));
  const [split]=await c.query('SELECT split_status,rider_id,delivery_fee,rider_amount,admin_amount FROM order_fee_splits WHERE order_id=?',[order.id]);
  assert.ok(split);
  assert.equal(Number(split.rider_id),Number(rider));
  assert.equal(Math.round((Number(split.rider_amount)+Number(split.admin_amount))*100),Math.round(Number(split.delivery_fee)*100));
  const [ledger]=await c.query('SELECT COUNT(*) AS n FROM rider_ledger WHERE order_id=? AND rider_id=?',[order.id,rider]);
  assert.ok(Number(split.delivery_fee)>0);
  assert.equal(split.split_status,'collected');
  assert.equal(Number(ledger.n),2);
  await c.rollback();
  const [rolledBack]=await c.query('SELECT COUNT(*) AS n FROM orders WHERE id=?',[order.id]);
  assert.equal(Number(rolledBack.n),0);
 } catch(error) {await c.rollback();throw error;}
 process.stdout.write(JSON.stringify({csvStrictConstraintVerified:true,assignedSettlementVerified:true,staffBridgeVerified:true,creationSuccess:success.length,creationRejected:results.length-success.length,cancellationAttempts:cancels.length,restoredOnce:true})+'\n');
} finally {await Promise.all(connections.map(x=>x.end()));}

} finally {await c.rollback().catch(()=>{});await c.end();}
