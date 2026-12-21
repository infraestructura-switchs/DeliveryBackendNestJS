import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { addressInput, allyInput, positiveId } from '../src/clients-allies/partners.service.js';

test('partner identifiers reject invalid or unsafe values', () => {
  assert.equal(positiveId('12'),12);
  for (const id of ['0','-1','1 OR 1=1','1.5',null,2147483648]) assert.throws(()=>positiveId(id),BadRequestException);
});
test('ally validates references, fields and rejects extra properties', () => {
  const b={name_:'Prueba',nit:'123',email:'fixture@example.invalid',phone:'000',whatapp_number:'000',
    address_id:'1',have_uniform:'1',box_types:[1,1,2]};
  assert.deepEqual(allyInput(b).boxes,[1,2]);
  for (const change of [{address_id:0},{email:'invalid'},{have_uniform:2},{box_types:[-1]},{status:'Desconocido'},{extra:true}])
    assert.throws(()=>allyInput({...b,...change}),BadRequestException);
});
test('address accepts empty optional fields and rejects malformed coordinates and postal codes', () => {
  const a={name:'Prueba',hno:'A',society:'Sector',area:'',landmark:'',pincode:'',latitude:'',longitude:''};
  assert.equal(addressInput(a)[5],0);
  for (const change of [{name:''},{pincode:'x'},{latitude:'NaN'},{extra:'x'}])
    assert.throws(()=>addressInput({...a,...change}),BadRequestException);
});

test('aliado conserva estado y valida acuerdo completo',()=>{
  const base={name_:'Prueba',nit:'123',email:'fixture@example.invalid',phone:'000',whatapp_number:'000',
    address_id:'1',have_uniform:'1',box_types:[],status:'Inactivo'};
  assert.equal(allyInput(base).status,'Inactivo');
  assert.deepEqual(allyInput({...base,agreement_rate:'120',agreement_start:'2026-01-01',agreement_end:'2026-12-31'}).agreement,
    {rate:120,start:'2026-01-01',end:'2026-12-31'});
  for(const changes of [{status:'Otro'},{agreement_rate:'1'},{agreement_rate:'-1',agreement_start:'2026-01-01',agreement_end:'2026-12-31'},
    {agreement_rate:'1',agreement_start:'2026-02-30',agreement_end:'2026-12-31'},
    {agreement_rate:'1',agreement_start:'2026-12-31',agreement_end:'2026-01-01'}])
    assert.throws(()=>allyInput({...base,...changes}),BadRequestException);
});
