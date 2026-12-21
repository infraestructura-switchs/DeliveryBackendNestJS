import test from 'node:test';
import assert from 'node:assert/strict';
import {BadRequestException,ConflictException,ForbiddenException,ServiceUnavailableException} from '@nestjs/common';
import {CashRegisterOperationsService,cashApprovalNote,cashHandoverStatus} from '../src/finance/cash-register-operations.js';

test('caja valida nota, entrega y rol antes de escribir',async()=>{
 assert.equal(cashApprovalNote(undefined),'');assert.equal(cashHandoverStatus('held'),'held');
 assert.throws(()=>cashApprovalNote('x'.repeat(192)),BadRequestException);
 assert.throws(()=>cashHandoverStatus('n_a'),BadRequestException);
 const service=new CashRegisterOperationsService({} as never);
 await assert.rejects(()=>service.approve(1,'',{id:1,role:4}),ForbiddenException);
 await assert.rejects(()=>service.handover(1,1,'held',{id:1,role:2}),ForbiddenException);
});

test('aprobación y entrega usan actor PHP, bloqueos y movimiento vinculado',async()=>{
 const saved={...process.env};
 Object.assign(process.env,{NODE_ENV:'test',CASH_WRITES_ENABLED:'true',DB_HOST:'127.0.0.1',DB_PORT:'3339',DB_NAME:'delivery_qa',DB_WRITE_USER:'qa-write',DB_USER:'qa-read',DB_WRITE_PASSWORD_FILE:'test'});
 try{
  const calls:[string,unknown[]][]=[];let status='pending_approval',type='cash_sale';
  const c={execute:async(sql:string,args:unknown[])=>{
   calls.push([sql,args]);
   if(sql.startsWith('SELECT username'))return [{username:'qa@example.invalid',rol_id:1,status:1}];
   if(sql.startsWith('SELECT id,email'))return [{id:9,email:'qa@example.invalid',rol_id:1,status:1}];
   if(sql.startsWith('SELECT id,status'))return [{id:3,status,closing_note:'Anterior'}];
   if(sql.startsWith('SELECT id,type'))return [{id:4,type}];
   return {};
  }};
  const writer={transaction:async(fn:(c:unknown)=>Promise<void>)=>fn(c)};
  const service=new CashRegisterOperationsService(writer as never);
  await service.approve(3,'Nueva',{id:2,role:1});
  assert.deepEqual(calls.at(-1)?.[1],[9,'Anterior\nNueva',3]);
  status='closed';await assert.rejects(()=>service.approve(3,'',{id:2,role:1}),ConflictException);
  await service.handover(3,4,'delivered',{id:2,role:1});
  assert.deepEqual(calls.at(-1)?.[1],['delivered',9,4,3]);
  type='other_sale';await assert.rejects(()=>service.handover(3,4,'held',{id:2,role:1}),ConflictException);
  process.env.CASH_WRITES_ENABLED='false';
  await assert.rejects(()=>service.approve(3,'',{id:2,role:1}),ServiceUnavailableException);
 }finally{for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}
});
