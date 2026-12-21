import test from 'node:test';
import assert from 'node:assert/strict';
import { OrdersService } from '../src/orders/orders.service.js';

test('rechaza pedidos que exceden los límites de procesamiento antes de escribir',async()=>{
  const env={NODE_ENV:'test',ORDER_WRITES_ENABLED:'true',DB_HOST:'127.0.0.1',DB_PORT:'3338',
    DB_NAME:'delivery_test',DB_USER:'reader',DB_WRITE_USER:'writer',DB_WRITE_PASSWORD_FILE:'local'};
  const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
  Object.assign(process.env,env);
  try{
    const service=new OrdersService({} as never,{transaction:()=>{throw Error('Escritura inesperada');}} as never);
    const body={clientId:1,addressId:1,paymentId:1,date:'2026-12-20',time:'12:00',
      timing:'on_delivery',tax:0,delivery:0,lines:[{productId:1,variant:'Unidad',quantity:1}]};
    await assert.rejects(service.create({...body,lines:Array(201).fill(body.lines[0])},1),{status:400});
    await assert.rejects(service.create({...body,lines:[{...body.lines[0],quantity:2147483648}]},1),{status:400});
    await assert.rejects(service.create({...body,lines:[{...body.lines[0],variant:'x'.repeat(256)}]},1),{status:400});
  }finally{
    for(const [key,value] of Object.entries(previous)){
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
});
