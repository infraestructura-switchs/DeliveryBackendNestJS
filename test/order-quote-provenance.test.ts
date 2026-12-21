import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateOrderQuote} from '../src/orders/order-quote-data.js';
import {ORDER_QUERIES as Q} from '../src/orders/order-queries.js';

test('identifica las tarifas que intervienen en la cotización por destino',async()=>{
  const data=new Map<string,Record<string,unknown>[]>([
    [Q.orderQuoteSettings,[{timezone:'America/Bogota'}]],
    [Q.orderQuoteCityActive,[{rate_city_id:3,base_value:5,additional:2}]],
    [Q.orderQuoteAllyActive,[{ally_rate_id:8,rate:20}]],
    [Q.orderQuoteDestinations,[{rate_destination_id:7,description:'centro',base_value:30,additional:0}]],
    [Q.orderQuoteCityName,[{city_name:'Ciudad de prueba'}]],
  ]);
  const result=await calculateOrderQuote(async sql=>data.get(sql)??[],
    {cityId:1,productId:2,areaId:0,address:'Centro'});
  assert.equal(result.quote.fee,'30.00');
  assert.equal(result.quote.source,'rate_destination');
  assert.equal(result.provenance.destinationRateId,'7');
  assert.equal(result.provenance.allyRateId,'8');
});
