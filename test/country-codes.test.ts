import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CountryCodesService } from '../src/country-codes/country-codes.service.js';
import { COUNTRY_CODES_LIST } from '../src/country-codes/country-codes.queries.js';

function makeService(existing=true){
  const calls:{sql:string;args:unknown[]}[]=[];
  const connection={execute:async(sql:string,args:unknown[]=[])=>{calls.push({sql,args});return sql.startsWith('SELECT')&&existing?[{id:4}]:[];}};
  const writer={transaction:async(fn:(c:typeof connection)=>Promise<unknown>)=>fn(connection)};
  const db={select:async(sql:string)=>{assert.equal(sql,COUNTRY_CODES_LIST);return [{id:4,ccode:'+57',status:1}];}};
  return {service:new CountryCodesService(db as never,writer as never),calls};
}

test('country code CRUD preserves PHP fields, required status and physical deletion',async()=>{
  const {service,calls}=makeService();
  assert.deepEqual(await service.list(),[{id:4,ccode:'+57',status:1}]);
  await service.save({ccode:'+58',status:'1'});
  await service.save({ccode:'+59',status:0},4);
  await service.remove(4);
  assert.deepEqual(calls.map(c=>c.sql),[
    'INSERT INTO code(ccode,status) VALUES (?,?)',
    'SELECT id FROM code WHERE id=? FOR UPDATE',
    'UPDATE code SET ccode=?,status=? WHERE id=?',
    'SELECT id FROM code WHERE id=? FOR UPDATE',
    'DELETE FROM code WHERE id=?',
  ]);
  assert.deepEqual(calls[0]!.args,['+58',1]);
  assert.deepEqual(calls[2]!.args,['+59',0,4]);
});

test('country code rejects missing values and unconfirmed properties',async()=>{
  const {service}=makeService();
  await assert.rejects(service.save({ccode:'',status:'1'}),BadRequestException);
  await assert.rejects(service.save({ccode:'+57',status:''}),BadRequestException);
  await assert.rejects(service.save({ccode:'+57',status:1,extra:'x'}),BadRequestException);
});

test('country code update and delete require an existing row',async()=>{
  const {service}=makeService(false);
  await assert.rejects(service.save({ccode:'+57',status:1},4),NotFoundException);
  await assert.rejects(service.remove(4),NotFoundException);
});
