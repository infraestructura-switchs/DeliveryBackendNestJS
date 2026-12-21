import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CoverageService, coverageKind } from '../src/coverage/coverage.service.js';
import type { ReadDatabase } from '../src/database/read-database.js';
import type { RateWriteDatabase } from '../src/database/rate-write-database.js';

function fixture() {
  const calls: {sql:string; values:unknown[]}[] = [];
  const connection = { execute: async (sql:string, values:unknown[]) => { calls.push({sql,values}); return []; } };
  const writer = { transaction: async (fn:(c:typeof connection)=>Promise<void>) => fn(connection) };
  return { calls, service:new CoverageService({} as ReadDatabase, writer as unknown as RateWriteDatabase) };
}
test('coverage kinds and area validation', async () => {
  const {service,calls} = fixture();
  assert.throws(() => coverageKind('other'), NotFoundException);
  assert.throws(() => service.create('areas', {name:'Área',dcharge:'NaN',cityId:'1',status:'1'}), BadRequestException);
  assert.throws(() => service.create('areas', {name:'Área',dcharge:'1',cityId:'1',status:'1',extra:true}), BadRequestException);
  await service.create('areas', {name:'Área sintética',dcharge:'19.875',cityId:'1',status:'1'});
  assert.deepEqual(calls[0]?.values, ['Área sintética','19.875','1','1']);
});
test('coverage rates preserve decimal strings and reject unknown fields', async () => {
  const {service,calls} = fixture();
  const rate = {baseValue:'123.45',additional:'1.123456',startDate:'2092-01-01',endDate:'2092-02-01',targetId:'1',status:'Activo'};
  await service.create('neighborhoods', rate);
  await service.create('destinations', rate);
  assert.deepEqual(calls[0]?.values, ['123.45','1.123456','2092-01-01','2092-02-01','1','Activo']);
  assert.deepEqual(calls[1]?.values, calls[0]?.values);
  assert.throws(() => service.create('destinations', {...rate,other:'x'}), BadRequestException);
  await assert.rejects(service.remove('areas','1'), NotFoundException);
});
