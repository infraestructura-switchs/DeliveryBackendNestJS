import test from 'node:test';
import assert from 'node:assert/strict';
import { CatalogService, catalogWritesEnabled, catalogImageCountAllowed } from '../src/catalog/catalog.service.js';

test('product listing associates presentation stock and dated discounts by product ID',async()=>{
  const db={select:async(sql:string)=>{
    if(sql.includes('FROM product_variant'))return [{id:2,product_id:1,label:'A',qty_on_hand:4}];
    if(sql.includes('FROM product_discount'))return [{id:3,product_id:1,variant_id:2,percent:'5.00',starts_on:'2026-01-01'}];
    return [{id:1,pname:'A'},{id:9,pname:'B'}];
  }};
  const service=new CatalogService(db as never,{} as never,{} as never);
  const rows=await service.list('products');
  const result=rows as unknown as {variants:unknown[];discounts:unknown[]}[];
  assert.equal((result[0]!.variants as unknown[]).length,1);
  assert.equal((result[0]!.discounts as unknown[]).length,1);
  assert.deepEqual(result[1]!.variants,[]);
  assert.deepEqual(result[1]!.discounts,[]);
});

test('product writes require explicitly enabled isolated synthetic tuple',()=>{
 const env={NODE_ENV:'test',CATALOG_WRITES_ENABLED:'true',DB_HOST:'127.0.0.1',DB_PORT:'3337',DB_NAME:'delivery_test',DB_USER:'reader',DB_WRITE_USER:'writer',DB_WRITE_PASSWORD_FILE:'local'};
 assert.equal(catalogWritesEnabled(env),true);
 assert.equal(catalogWritesEnabled({...env,DB_PORT:'3339',DB_NAME:'delivery_qa'}),true);
 for(const override of [{NODE_ENV:'development'},{CATALOG_WRITES_ENABLED:'false'},{DB_HOST:'localhost'},{DB_PORT:'3338'},{DB_NAME:'other'},{DB_WRITE_USER:'reader'},{DB_WRITE_PASSWORD_FILE:''}])
  assert.equal(catalogWritesEnabled({...env,...override}),false);
 assert.equal(catalogWritesEnabled({}),false);
});

test('CSV requires a file before previewing',async()=>{
 const service=new CatalogService({} as never,{} as never,{} as never);
 await assert.rejects(service.importCsv(undefined),{status:400});
});

test('PHP limits related images to three on product creation',()=>{
 assert.equal(catalogImageCountAllowed(3,true),true);
 assert.equal(catalogImageCountAllowed(4,true),false);
 assert.equal(catalogImageCountAllowed(4,false),true);
 assert.equal(catalogImageCountAllowed(-1,false),false);
});
