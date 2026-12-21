import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { clientAddressInput, PartnersService, publicPartnerRow, walletCreditInput } from '../src/clients-allies/partners.service.js';

const form = {city_id:'1',type:'Casa',name:'Prueba',hno:'',society:'Sector',area:'',landmark:'',pincode:'',latitude:'',longitude:''};
test('baja de cliente conserva vínculos y saldo',async()=>{
  for(const dependency of ['user','wallet','address','orders','feedback','rate_order','uread','none']){
    const calls:string[]=[];
    const writer={transaction:async(fn:(c:unknown)=>Promise<void>)=>fn({execute:async(sql:string)=>{
      calls.push(sql);
      if(sql.startsWith('SELECT id,user_id'))return [{id:1,user_id:dependency==='user'?2:null,wallet:dependency==='wallet'?1:0}];
      if(sql.startsWith('SELECT')&&dependency!=='none'&&sql.includes('FROM '+dependency+' '))return [{id:3}];
      return [];
    }})};
    const service=new PartnersService({} as never,writer as never);
    if(dependency==='none')await service.deleteClient(1);
    else await assert.rejects(()=>service.deleteClient(1),ConflictException);
    assert.equal(calls.some(sql=>sql.startsWith('DELETE')),dependency==='none');
  }
});
test('abono valida importe positivo y bloquea cliente antes del incremento',async()=>{
  for(const amount of ['0','-1','NaN','1e3','1.234'])assert.throws(()=>walletCreditInput({amount}),BadRequestException);
  assert.equal(walletCreditInput({amount:'12.50'}),'12.50');
  const calls:{sql:string;args:unknown[]}[]=[];
  const writer={transaction:async(fn:(c:unknown)=>Promise<void>)=>fn({execute:async(sql:string,args:unknown[])=>{
    calls.push({sql,args});return sql.startsWith('SELECT')?[{id:1}]:[];
  }})};
  const service=new PartnersService({} as never,writer as never);
  await service.creditWallet(1,{amount:'12.50'},2);
  assert.match(calls[0]!.sql,/FOR UPDATE/);
  assert.deepEqual(calls[1]!.args,['12.50',1]);
  await assert.rejects(()=>service.creditWallet(1,{amount:'12.50'},0),BadRequestException);
});
test('lecturas de cliente serializan enteros grandes sin pérdida',async()=>{
  const db={select:async()=>[{id:9007199254740993n,city_id:7n,name:'Sintético'}]};
  const service=new PartnersService(db as never,{} as never);
  const rows=await service.clientAddresses(1);
  assert.equal(JSON.parse(JSON.stringify(rows))[0].id,'9007199254740993');
  assert.equal(publicPartnerRow({id:7n}).id,'7');
});
test('normaliza dirección de cliente y rechaza tipos ajenos', () => {
  const result=clientAddressInput(form);
  assert.equal(result.hno,'-');
  assert.equal(result.pin,0);
  for(const changes of [{type:'Aliado'},{city_id:0},{society:'',hno:''},{latitude:'NaN'},{uid:9}])
    assert.throws(()=>clientAddressInput({...form,...changes}),BadRequestException);
});
test('impide editar una dirección ajena y no escribe', async () => {
  const calls:string[]=[];
  const writer={transaction:async (fn:(c:unknown)=>Promise<void>)=>fn({execute:async (sql:string)=>{
    calls.push(sql);
    if(sql.includes('FROM client'))return [{id:1}];
    if(sql.includes('FROM city'))return [{city_name:'Ciudad de prueba'}];
    return [];
  }})};
  const service=new PartnersService({} as never,writer as never);
  await assert.rejects(()=>service.saveClientAddress(1,form,2),NotFoundException);
  assert.ok(calls.some(sql=>sql.includes('id=? AND uid=?')));
  assert.ok(!calls.some(sql=>/^(UPDATE|INSERT)/.test(sql)));
});
test('creación usa cliente y ciudad verificados y área predeterminada', async () => {
  const calls:{sql:string,args:unknown[]}[]=[];
  const writer={transaction:async (fn:(c:unknown)=>Promise<void>)=>fn({execute:async (sql:string,args:unknown[])=>{
    calls.push({sql,args});
    if(sql.includes('FROM client'))return [{id:1}];
    if(sql.includes('FROM city'))return [{city_name:'Ciudad de prueba'}];
    return [];
  }})};
  const service=new PartnersService({} as never,writer as never);
  await service.saveClientAddress(1,form);
  const insert=calls.find(c=>c.sql.startsWith('INSERT'));
  assert.ok(insert);
  assert.equal(insert.args[2],'Ciudad de prueba');
  assert.equal(insert.args.at(-1),1);
});
