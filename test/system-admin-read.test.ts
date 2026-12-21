import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { READ_QUERIES } from '../src/database/read-queries.js';
import { SystemAdminService } from '../src/system-admin/system-admin.service.js';

test('admin list and profile use the read pool without password fields or write access', async () => {
  const calls: { sql: string; args: unknown[] }[] = [];
  const reader = { select: async (sql: string, args: unknown[] = []) => {
    calls.push({ sql, args });
    return args[0] === 9 ? [] : [{ id: 1, username: 'test@example.invalid', rol_id: 1, status: 1 }];
  } };
  const writer = { transaction: () => { throw new Error('Unexpected write pool access'); } };
  const service = new SystemAdminService(writer as never, reader as never);
  assert.equal((await service.list()).length, 1);
  assert.equal((await service.profile(1)).id, 1);
  await assert.rejects(service.profile(9), NotFoundException);
  await assert.rejects(service.profile(-1), BadRequestException);
  assert.deepEqual(calls, [
    { sql: READ_QUERIES.adminList, args: [] },
    { sql: READ_QUERIES.adminProfile, args: [1] },
    { sql: READ_QUERIES.adminProfile, args: [9] },
  ]);
  for (const { sql } of calls) assert.doesNotMatch(sql, /password/i);
});

test('roles disponibles y rechazo de referencias de rol inexistentes',async()=>{
  const calls:string[]=[];
  const reader={select:async(sql:string)=>{assert.equal(sql,READ_QUERIES.adminRoles);return [{rol_id:1},{rol_id:7}];}};
  const writer={transaction:async(fn:(c:unknown)=>Promise<unknown>)=>fn({query:async(sql:string)=>{
    calls.push(sql);
    if(sql.includes('ORDER BY id FOR UPDATE'))return [{id:1,rol_id:1,status:1,username:'test@example.invalid'}];
    return [];
  }})};
  const service=new SystemAdminService(writer as never,reader as never);
  assert.deepEqual(await service.roles(),[1]);
  await assert.rejects(()=>service.save(1,undefined,{username:'new@example.invalid',password:'test-password',
    password_confirm:'test-password',rol_id:3,status:1}),BadRequestException);
  assert.ok(calls.some(sql=>sql.includes('FROM rol WHERE rol_id=')));
  assert.ok(!calls.some(sql=>sql.startsWith('INSERT')));
});
