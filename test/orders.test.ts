import test from 'node:test';
import assert from 'node:assert/strict';
import { ServiceUnavailableException } from '@nestjs/common';
import { OrdersService } from '../src/orders/orders.service.js';
import { ORDER_QUERIES as Q } from '../src/orders/order-queries.js';
import { orderQuote } from '../src/orders/order-quote.js';

test('detalle de dirección limita la unión al propietario del pedido',()=>{
  assert.match(Q.orderDetail,/LEFT JOIN address ad ON ad\.id=o\.address_id AND ad\.uid=o\.uid/);
  assert.match(Q.orderDetail,/ad\.name AS address_name,ad\.type AS address_type/);
});

test('tarifa sin GPS conserva prioridad PHP y mínimo del aliado',()=>{
  const base={address:'Calle Centro',today:'2026-01-01',destinations:[
    {description:'Centro',base_value:'10',start_date:'2025-01-01',end_date:'2027-01-01'},
    {description:'Calle Centro',base_value:'12',start_date:'2025-01-01',end_date:'2027-01-01'},
  ],ally:{rate:'15'},city:{base_value:'8'},area:{dcharge:'4'}};
  assert.deepEqual(orderQuote(base),{fee:'15.00',source:'rate_destination'});
  assert.deepEqual(orderQuote({...base,destinations:[]}),{fee:'15.00',source:'ally_rate'});
  assert.deepEqual(orderQuote({...base,destinations:[],ally:undefined}),{fee:'8.00',source:'rate_city_base'});
  assert.deepEqual(orderQuote({...base,destinations:[],ally:undefined,city:undefined}),{fee:'4.00',source:'area'});
  assert.deepEqual(orderQuote({...base,destinations:[],ally:undefined,city:undefined,area:undefined}),{fee:null,source:'unavailable'});
});

test('opciones del pedido respetan ciudades permitidas y ciudad predeterminada',async()=>{
  const db={select:async(sql:string)=>{
    if(sql===Q.orderFormSettings)return [{default_city_id:2,order_city_ids:'2,4'}];
    if(sql===Q.orderFormCities)return [{city_id:1n},{city_id:2n},{city_id:4n}];
    return [];
  }};
  const service=new OrdersService(db as never,{} as never);
  const options=await service.formOptions();
  assert.deepEqual(options.cities,[{city_id:'2'},{city_id:'4'}]);
  assert.equal(options.defaultCityId,'2');
  assert.deepEqual(options.products,[]);
});

test('escrituras de pedidos permanecen bloqueadas fuera del laboratorio',async()=>{
  let writes=0;
  const writer={transaction:async(fn:(c:unknown)=>Promise<void>)=>fn({execute:async(sql:string)=>{
    if(sql.startsWith('SELECT'))return [{id:1,status:'completed',button_status:'0'}];
    writes++;return [];
  }})};
  const service=new OrdersService({} as never,writer as never);
  await assert.rejects(service.status(1,'completed',1),ServiceUnavailableException);
  await assert.rejects(service.status(1,'processing',1),ServiceUnavailableException);
  await assert.rejects(service.assign(1,2,1),ServiceUnavailableException);
  assert.equal(writes,0);
});
