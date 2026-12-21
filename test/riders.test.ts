import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { ledgerJsonRow, riderBoxInput, riderPresence, RidersService } from '../src/riders/riders.service.js';
import { RIDER_QUERIES } from '../src/riders/rider-queries.js';
import { READ_QUERIES } from '../src/database/read-queries.js';
import { RiderProfileService, riderProfileInput } from '../src/riders/rider-profile.service.js';
import { compare } from 'bcryptjs';
import { RiderOperationsService, capInput } from '../src/riders/rider-operations.service.js';
import { ConflictException } from '@nestjs/common';
import { NotFoundException } from '@nestjs/common';

test('rider box references require positive ids and reject extra fields',()=>{
  assert.deepEqual(riderBoxInput({rider_id:'1',delivery_box_id:'2'}),[1,2]);
  for(const v of [null,{}, {rider_id:0,delivery_box_id:2},{rider_id:1,delivery_box_id:'1 OR 1=1'},
    {rider_id:1,delivery_box_id:2,status:'Activo'}])assert.throws(()=>riderBoxInput(v),BadRequestException);
});

const profile={name:'Sintético',mobile:'123456',email:'rider@example.invalid',password:'test-password',city_id:1,aid:2,address:'QA',have_uniform:0,status:1,identification_document_id:3,identification_number:'QA123'};
test('presence mirrors PHP minute rounding, missing and future locations',()=>{
  assert.deepEqual(riderPresence(1,359,5),{presence:'active',age_minutes:5});
  assert.deepEqual(riderPresence(1,360,5),{presence:'stale',age_minutes:6});
  assert.deepEqual(riderPresence(1,null,5),{presence:'stale',age_minutes:null});
  assert.deepEqual(riderPresence(1,-120,5),{presence:'active',age_minutes:0});
  assert.deepEqual(riderPresence(0,120,5),{presence:'offline',age_minutes:2});
});
test('waiver locks rider and rejects foreign or processed ledger entries',async()=>{
  const calls:string[]=[];let row:Record<string,unknown>[]=[];
  const writer={transaction:async(fn:(c:unknown)=>Promise<void>)=>fn({execute:async(sql:string)=>{calls.push(sql);
    if(sql.startsWith('SELECT id FROM rider '))return [{id:1}];if(sql.startsWith('SELECT note,status'))return row;return [];}})};
  const service=new RiderOperationsService({} as never,writer as never);
  await assert.rejects(()=>service.waive(1,'2',{}),NotFoundException);
  row=[{status:'posted'}];await assert.rejects(()=>service.waive(1,'2',{}),ConflictException);
  assert.ok(!calls.some(s=>s.startsWith('UPDATE')));
  row=[{status:'pending',note:'QA'}];await service.waive(1,'2',{note:'QA note'});
  assert.ok(calls.some(s=>s.startsWith("UPDATE rider_ledger SET status='waived'")));
});
test('cap input requires future timestamp and valid references',()=>{
  const valid={rider_id:1,allowed_max:4,reason:'QA',expires_at:'2099-01-01T00:00:00.000Z'};
  assert.equal(capInput(valid).max,4);
  for(const v of [{...valid,expires_at:'2000-01-01T00:00:00.000Z'},{...valid,reason:''},{...valid,rider_id:0},{...valid,extra:1}])
    assert.throws(()=>capInput(v),BadRequestException);
});
test('cap listing uses PHP timezone when the database timezone is null',async()=>{
  const queries:string[]=[];
  const db={select:async(sql:string,values:unknown[]=[])=>{
    queries.push(sql);
    if(sql.includes('rider_max_open_orders'))return [{rider_max_open_orders:3,timezone:null}];
    if(sql.includes('rider_order_cap_exceptions'))assert.match(String(values[0]),/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
    return [];
  }};
  const result=await new RiderOperationsService(db as never,{} as never).caps();
  assert.equal(result.base,3);
  assert.ok(queries.some(q=>q.includes('rider_order_cap_exceptions')));
});
test('rider profile validates required references and password on insert',()=>{
  assert.equal(riderProfileInput({...profile,password:''},true).password,'');
  for(const value of [{...profile,password:''},{...profile,aid:0},{...profile,email:'bad'},{...profile,identification_number:'PENDIENTE-1'},
    {...profile,password:'x'.repeat(73)},{...profile,extra:true}])assert.throws(()=>riderProfileInput(value),BadRequestException);
});
test('rider creation hashes password and links user, profile and cash in one transaction',async()=>{
  const calls:[string,unknown[]][]=[];
  const writer={transaction:async(fn:(c:unknown)=>Promise<void>)=>fn({execute:async(sql:string,args:unknown[])=>{
    calls.push([sql,args]);if(sql.startsWith('SELECT id FROM area_db')||sql.startsWith('SELECT id FROM identification_documents'))return [{id:1}];
    if(sql.startsWith('INSERT INTO users'))return {insertId:7};if(sql.startsWith('INSERT INTO rider'))return {insertId:8};return [];
  }})};
  await new RiderProfileService({} as never,writer as never).save(profile);
  const user=calls.find(([sql])=>sql.startsWith('INSERT INTO users'))!;
  assert.notEqual(user[1][4],profile.password);assert.ok(await compare(profile.password,String(user[1][4])));
  assert.equal(calls.find(([sql])=>sql.startsWith('INSERT INTO rider'))![1][0],7);
  assert.equal(calls.find(([sql])=>sql.startsWith('INSERT INTO cash_registers'))![1][0],8);
});
test('rider editing preserves password and synchronizes linked identity',async()=>{
  const calls:[string,unknown[]][]=[];
  const writer={transaction:async(fn:(c:unknown)=>Promise<void>)=>fn({execute:async(sql:string,args:unknown[])=>{
    calls.push([sql,args]);
    if(sql.startsWith('SELECT id FROM area_db')||sql.startsWith('SELECT id FROM identification_documents'))return [{id:1}];
    if(sql.startsWith('SELECT id,user_id FROM rider'))return [{id:8,user_id:7}];
    if(sql.startsWith('SELECT id,rol_id FROM users'))return [{id:7,rol_id:0}];
    if(sql.startsWith('SELECT id FROM cash_registers'))return [{id:9}];return [];
  }})};
  await new RiderProfileService({} as never,writer as never).save({...profile,password:''},8);
  assert.ok(calls.some(([sql])=>sql.startsWith('UPDATE users SET name=')));
  assert.ok(calls.some(([sql])=>sql.startsWith('UPDATE client SET identification')));
  assert.ok(calls.some(([sql])=>sql.startsWith('UPDATE rider SET')));
  assert.ok(!calls.some(([sql])=>sql.includes('SET password=')||sql.startsWith('INSERT INTO cash_registers')));
});
test('rider password change requires confirmation and writes only linked rider user',async()=>{
  const calls:[string,unknown[]][]=[];
  const writer={transaction:async(fn:(c:unknown)=>Promise<void>)=>fn({execute:async(sql:string,args:unknown[])=>{
    calls.push([sql,args]);if(sql.startsWith('SELECT user_id'))return [{user_id:7}];
    if(sql.startsWith('SELECT id,rol_id'))return [{id:7,rol_id:0}];return [];
  }})};
  const service=new RiderProfileService({} as never,writer as never);
  await assert.rejects(()=>service.password(8,{password:'test',confirm:'different'}),BadRequestException);
  assert.equal(calls.length,0);
  await service.password(8,{password:'test-password',confirm:'test-password'});
  const update=calls.find(([sql])=>sql.startsWith('UPDATE users'))!;
  assert.ok(await compare('test-password',String(update[1][0])));assert.equal(update[1][1],7);
});

test('ledger is read-only, scoped to rider and serializes bigint',async()=>{
  const calls:[string,readonly unknown[]][]=[];
  const db={select:async(sql:string,params:readonly unknown[]=[])=>{
    calls.push([sql,params]);
    if(sql===RIDER_QUERIES.ledgerRider)return [{id:4,name:'Sintético'}];
    if(sql===RIDER_QUERIES.ledgerSummary)return [{balance:'12.50',pending:'2.00'}];
    if(sql===RIDER_QUERIES.ledgerCurrencyTable||sql===RIDER_QUERIES.ledgerCurrencyColumn)return [{present:1}];
    if(sql===RIDER_QUERIES.ledgerCurrencyId)return [{currency_id:2}];
    if(sql===RIDER_QUERIES.ledgerLegacyCurrency)return [{currency:'$'}];
    if(sql===RIDER_QUERIES.ledgerCurrencies)return [{id:2,currency_symbol:'¤',currency_position:'right',no_of_decimal:3}];
    return [{id:12n,order_id:9n,amount:'2.00'}];
  }};
  const result=await new RidersService(db as never,{} as never).ledger(4);
  assert.doesNotThrow(()=>JSON.stringify(result));
  assert.equal(result.moves[0]!.id,'12');
  assert.equal(result.currency.currency_symbol,'¤');
  for(const [sql,params] of calls){assert.ok(Object.values(READ_QUERIES).includes(sql as never));
    assert.deepEqual(params,[RIDER_QUERIES.ledgerRider,RIDER_QUERIES.ledgerSummary,RIDER_QUERIES.ledgerMoves].includes(sql as never)?[4]:[]);}
  assert.deepEqual(ledgerJsonRow({id:1n}),{id:'1'});
});

test('rider status validates input and locks the rider before updating',async()=>{
  const calls: [string,unknown[]][]=[];
  let exists=true;
  const writer={transaction:async(fn:(c:unknown)=>Promise<void>)=>fn({execute:async(sql:string,args:unknown[])=>{
    calls.push([sql,args]);return sql.startsWith('SELECT')?(exists?[{id:1}]:[]):[];
  }})};
  const service=new RidersService({} as never,writer as never);
  await assert.rejects(()=>service.status(1,2),BadRequestException);
  assert.equal(calls.length,0);
  await service.status(1,0);
  assert.match(calls[0]![0],/FOR UPDATE/);
  assert.deepEqual(calls[1]![1],[0,1]);
  calls.length=0;exists=false;
  await assert.rejects(()=>service.status(1,1),NotFoundException);
  assert.equal(calls.length,1);
});
