import test from 'node:test';
import assert from 'node:assert/strict';
import {orderQuote} from '../src/orders/order-quote.js';
import {validOrderDateTime} from '../src/orders/order-create-transaction.js';

test('fecha y hora rechazan fechas inexistentes y valores fuera de rango',()=>{
 assert.equal(validOrderDateTime('2028-02-29','23:59'),true);
 for(const [d,t] of [['2027-02-29','12:00'],['2028-13-01','12:00'],['2028-01-01','24:00'],['2028-01-01','12:60']])
  assert.equal(validOrderDateTime(d!,t!),false);
});
test('tarifa GPS usa origen aliado o centro conocido y cobra kilómetros completos',()=>{
 const base={address:'Centro',today:'2026-12-16',destinations:[],ally:{rate:10,ally_lat:4,ally_lng:-76},city:{base_value:8,additional:2},area:undefined};
 assert.deepEqual(orderQuote({...base,latitude:4,longitude:-76}),{fee:'10.00',source:'ally_gps'});
 assert.deepEqual(orderQuote({...base,latitude:4.01,longitude:-76}),{fee:'14.00',source:'ally_gps'});
 assert.deepEqual(orderQuote({...base,ally:undefined,cityName:'Tuluá',latitude:4.08466,longitude:-76.19536}),{fee:'8.00',source:'rate_city_gps'});
});
test('tarifa conserva cero y valores negativos del origen y permite ausencia',()=>{
 const base={address:'',today:'2026-12-16',destinations:[],ally:undefined,city:undefined,area:undefined};
 assert.deepEqual(orderQuote({...base,city:{base_value:0}}),{fee:'0.00',source:'rate_city_base'});
 assert.deepEqual(orderQuote({...base,city:{base_value:-2.5}}),{fee:'-2.50',source:'rate_city_base'});
 assert.deepEqual(orderQuote(base),{fee:null,source:'unavailable'});
});

test('destino distingue tarifa GPS de base como PHP',()=>{
 const base={address:'Centro',today:'2026-12-16',destinations:[{description:'Centro',base_value:8,additional:2}],
   ally:{rate:10,ally_lat:4,ally_lng:-76},city:undefined,area:undefined};
 assert.deepEqual(orderQuote(base),{fee:'10.00',source:'rate_destination'});
 assert.deepEqual(orderQuote({...base,latitude:4.01,longitude:-76}),{fee:'12.00',source:'rate_destination_gps'});
});
