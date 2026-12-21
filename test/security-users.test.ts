import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { compare } from 'bcryptjs';
import { SecurityUsersService, securityUserId } from '../src/system-admin/security-users.service.js';
import { SECURITY_USERS_QUERIES as Q } from '../src/system-admin/security-users.queries.js';
import { READ_QUERIES } from '../src/database/read-queries.js';

test('identificadores de cuenta conservan precisión y rechazan entradas inválidas',()=>{
  assert.equal(securityUserId('9007199254740993'),'9007199254740993');
  for(const id of ['0','-1','1 OR 1=1','9223372036854775808'])assert.throws(()=>securityUserId(id),BadRequestException);
});
test('lecturas autorizadas no seleccionan credenciales',()=>{
  const allowed=Object.values(READ_QUERIES);
  for(const sql of Object.values(Q)){
    assert.ok(allowed.includes(sql));
    assert.doesNotMatch(sql,/password|remember_token/i);
  }
});
test('detalle conserva vínculos y serializa identificadores',async()=>{
  const db={select:async(sql:string,args:unknown[])=>{
    if(sql===Q.documents)return [];
    assert.equal(args[0],'9007199254740993');
    if(sql===Q.detail)return [{id:9007199254740993n,name:'Prueba'}];
    if(sql===Q.rider)return [{id:3,name:'Repartidor de prueba'}];
    return [];
  }};
  const service=new SecurityUsersService(db as never,{} as never);
  const row=await service.detail('9007199254740993');
  assert.equal(row.id,'9007199254740993');
  assert.deepEqual(row.rider,{id:3,name:'Repartidor de prueba'});
  assert.equal(row.client,null);
  await assert.rejects(()=>new SecurityUsersService({select:async()=>[]} as never,{} as never).detail('1'),NotFoundException);
});
test('identidad no staff sincroniza perfiles y documento dentro de transacción',async()=>{
  const calls:{sql:string;args:unknown[]}[]=[];
  const writer={transaction:async(fn:(c:unknown)=>Promise<unknown>)=>fn({execute:async(sql:string,args:unknown[]=[])=>{
    calls.push({sql,args});
      if (sql.includes('LOWER(username)')) return [];
    if(sql.includes('FROM admin WHERE'))return [{username:'admin@example.invalid',rol_id:1,status:1}];
    if(sql.startsWith('SELECT id,email,rol_id,status'))return [{id:19,email:'admin@example.invalid',rol_id:1,status:1}];
    if(sql.startsWith('SELECT id,rol_id,email,status FROM users'))return [{id:3,rol_id:0}];
    if(sql.includes('FROM identification_documents'))return [{id:7}];
    if(sql.startsWith('SELECT id FROM rider'))return [{id:4}];
    if(sql.startsWith('SELECT id FROM client'))return [{id:5}];
    return [];
  }})};
  const service=new SecurityUsersService({} as never,writer as never);
  await service.updateIdentity('3',{name:'Prueba',email:'fixture@example.invalid',phone_code:'0',phone_number:'000',
    status:1,document_id:'7',document_number:'TEST'},9);
  assert.ok(calls.some(c=>c.sql.startsWith('UPDATE users')));
  assert.ok(calls.some(c=>c.sql.startsWith('UPDATE rider')&&c.args.at(-1)===4));
  assert.ok(calls.some(c=>c.sql.startsWith('UPDATE client')&&c.args.at(-1)===5));
});
test('contraseña no staff se guarda con bcrypt y personal sin correspondencia queda protegido',async()=>{
  let role=0,stored='';
  const writer={transaction:async(fn:(c:unknown)=>Promise<unknown>)=>fn({execute:async(sql:string,args:unknown[]=[])=>{
      if (sql.includes('LOWER(username)')) return [];
    if(sql.includes('FROM admin WHERE'))return [{username:'admin@example.invalid',rol_id:1,status:1}];
    if(sql.startsWith('SELECT id,email,rol_id,status'))return [{id:19,email:'admin@example.invalid',rol_id:1,status:1}];
    if(sql.startsWith('SELECT id,rol_id,email,status FROM users'))return [{id:3,rol_id:role}];
    if(sql.startsWith('UPDATE users SET password'))stored=String(args[0]);
    return [];
  }})};
  const service=new SecurityUsersService({} as never,writer as never);
  await service.updatePassword('3',{password:'fixture-password',confirm:'fixture-password'},9);
  assert.ok(await compare('fixture-password',stored));
  role=1;stored='';
  await assert.rejects(()=>service.updatePassword('3',{password:'fixture-password',confirm:'fixture-password'},9),ConflictException);
  assert.equal(stored,'');
});
test('filtros se parametrizan y se validan',async()=>{
  let args:unknown[]=[];
  const service=new SecurityUsersService({select:async(_sql:string,values:unknown[])=>{args=values;return [];}} as never,{} as never);
  await service.list(' Prueba ','client','1');
  assert.deepEqual(args,['Prueba','Prueba','Prueba','Prueba','client','client','client','client','client','1','1']);
  await assert.rejects(()=>service.list('','invalid','all'),BadRequestException);
});
test('filtros de cliente y repartidor admiten cuentas con ambos vínculos',()=>{
  assert.match(Q.list,/'client' AND rol_id=0 AND EXISTS\(SELECT 1 FROM client c WHERE c.user_id=accounts.id\)/);
  assert.match(Q.list,/'rider' AND rol_id=0 AND EXISTS\(SELECT 1 FROM rider r WHERE r.user_id=accounts.id\)/);
  assert.doesNotMatch(Q.list,/account_type=\?/);
});
