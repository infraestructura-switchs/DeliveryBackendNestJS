import test from 'node:test';
import assert from 'node:assert/strict';
import { RateWriteDatabase, TransactionOutcomeUnknown } from '../src/database/rate-write-database.js';
function database(connection:object){
  const db=Object.create(RateWriteDatabase.prototype) as RateWriteDatabase;
  (db as unknown as {pool:unknown}).pool={getConnection:async()=>connection};
  return db;
}
test('commit incierto conserva el estado para reconciliacion',async()=>{
  let released=false,rolled=false;
  const db=database({beginTransaction:async()=>{},commit:async()=>{throw Error();},
    rollback:async()=>{rolled=true;},release:()=>{released=true;}});
  await assert.rejects(db.transaction(async()=>true),TransactionOutcomeUnknown);
  assert.equal(released,true);assert.equal(rolled,false);
});
test('fallo previo al commit revierte y conserva el error original',async()=>{
  let rolled=false;const error=Error('synthetic');
  const db=database({beginTransaction:async()=>{},commit:async()=>{throw Error('unexpected');},
    rollback:async()=>{rolled=true;},release:()=>{}});
  await assert.rejects(db.transaction(async()=>{throw error;}),e=>e===error);
  assert.equal(rolled,true);
});
