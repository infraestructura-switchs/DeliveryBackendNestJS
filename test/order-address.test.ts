import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOrderAddress} from '../src/orders/order-address-create.js';

test('dirección nueva admite tipos de cliente y aplica nombre predeterminado',()=>{
 assert.deepEqual(parseOrderAddress({cityId:'7',type:'Casa',name:' ',address:' Calle 10 ',landmark:' Parque '}),
  {cityId:7,type:'Casa',name:'Casa',address:'Calle 10',landmark:'Parque'});
});
test('dirección rechaza tipo Aliado, campos adicionales y datos incompletos',()=>{
 const valid={cityId:7,type:'Trabajo',name:'',address:'Calle 10',landmark:''};
 for(const invalid of [{...valid,type:'Aliado'},{...valid,uid:1},{...valid,address:'  '},{...valid,cityId:0}])
  assert.throws(()=>parseOrderAddress(invalid));
});

test('dirección acepta una línea breve no vacía como el helper PHP',()=>{
 assert.equal(parseOrderAddress({cityId:7,type:'Casa',name:'',address:' A ',landmark:''}).address,'A');
});
