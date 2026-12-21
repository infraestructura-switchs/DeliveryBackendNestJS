import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import { resolvePhpActor } from '../src/system-admin/admin-identity.js';

test('actor usa users.id y correo PHP, nunca admin.id por coincidencia',async()=>{
  const c={execute:async(sql:string)=>sql.includes('FROM admin')
    ?[{username:'admin@example.invalid',rol_id:1,status:1}]
    :[{id:31n,email:'admin@example.invalid',rol_id:1,status:1}]};
  assert.deepEqual(await resolvePhpActor(c as never,9),{id:31,name:'admin@example.invalid'});
});
test('actor sin correspondencia única, activa y de igual rol se deniega',async()=>{
  for(const users of [[],[{id:1,email:'admin@example.invalid',rol_id:2,status:1}],
    [{id:1,email:'admin@example.invalid',rol_id:1,status:0}],
    [{id:1,email:'admin@example.invalid',rol_id:1,status:1},{id:2,email:'admin@example.invalid',rol_id:1,status:1}]]){
    const c={execute:async(sql:string)=>sql.includes('FROM admin')
      ?[{username:'admin@example.invalid',rol_id:1,status:1}]:users};
    await assert.rejects(()=>resolvePhpActor(c as never,9),ForbiddenException);
  }
});
