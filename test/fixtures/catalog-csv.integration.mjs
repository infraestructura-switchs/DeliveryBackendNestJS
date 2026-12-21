import assert from 'node:assert/strict';
import process from 'node:process';
import {Buffer} from 'node:buffer';
import {log} from 'node:console';
import mariadb from 'mariadb';
import {CatalogService} from '../../dist/catalog/catalog.service.js';
import {CSV_HEADERS} from '../../dist/catalog/csv-preview.js';
import {insertOrderClient,parseOrderClient,prepareOrderClient} from '../../dist/orders/order-client-create.js';
import {compare} from 'bcryptjs';
Object.assign(process.env,{NODE_ENV:'test',CATALOG_WRITES_ENABLED:'true',DB_HOST:'127.0.0.1',DB_PORT:'3337',DB_NAME:'delivery_test',DB_USER:'reader',DB_WRITE_USER:'writer',DB_WRITE_PASSWORD_FILE:'fixture'});
const pool=mariadb.createPool({host:'127.0.0.1',port:3306,user:'root',password:'fixture-only',database:'delivery_test',connectionLimit:2});
const writer={transaction:async fn=>{const c=await pool.getConnection();try{await c.beginTransaction();try{const v=await fn(c);await c.commit();return v;}catch(e){await c.rollback();throw e;}}finally{c.release();}}};
const service=new CatalogService({},writer,{});
const row=['Producto de prueba','','','Aliado de prueba','1','2','Descripción','Unidad$;Caja','10.25$;20','1','1','5','0'];
const file=rows=>({originalname:'fixture.csv',buffer:Buffer.from([CSV_HEADERS,...rows].map(r=>r.join(',')).join('\n'))});
try {
  assert.deepEqual(await service.commitCsv(file([row])),{imported:1});
  const [product]=await pool.query('SELECT id,allyid,stock,discount FROM product');
  assert.equal(product.allyid,3);assert.equal(product.stock,1);assert.equal(product.discount,5);
  const variants=await pool.query('SELECT price,qty_on_hand FROM product_variant ORDER BY sort_order');
  assert.deepEqual(variants.map(v=>[String(v.price),v.qty_on_hand]),[['10.25',null],['20.00',null]]);
  assert.equal((await pool.query('SELECT COUNT(*) n FROM product_discount'))[0].n,1n);
  await assert.rejects(service.commitCsv(file([row])));
  await assert.rejects(service.commitCsv(file([[...row.slice(0,3),'Ausente',...row.slice(4)]])));
  await assert.rejects(service.commitCsv(file([['Otro',...row.slice(1)],['Rechazado',...row.slice(1)]])));
  assert.equal((await pool.query('SELECT COUNT(*) n FROM product'))[0].n,1n);
  await pool.query("INSERT INTO ally VALUES(4,'Aliado de prueba','Activo')");
  await assert.rejects(service.commitCsv(file([['Ambiguo',...row.slice(1)]])));
  const input=parseOrderClient({name:'Cliente sintético',mobile:'0000000001',email:'',ccode:'+57',documentId:1,documentNumber:'LAB-1'});
  const credentials=await prepareOrderClient();
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();const client=await insertOrderClient(c,input,credentials);await c.commit();
    const [user]=await pool.query('SELECT u.password FROM users u JOIN client c ON c.user_id=u.id WHERE c.id=?',[client.id]);
    assert.ok(await compare(client.password,user.password));
    await c.beginTransaction();await assert.rejects(insertOrderClient(c,input,credentials));await c.rollback();
    assert.equal((await pool.query('SELECT COUNT(*) n FROM client'))[0].n,1n);
  }finally{c.release();}
  log('CSV y cliente MariaDB sintéticos: persistencia, duplicados, ambigüedad y rollback verificados');
}finally{await pool.end();}
