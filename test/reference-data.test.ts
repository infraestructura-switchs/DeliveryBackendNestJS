import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { ReferenceDataService } from '../src/system-admin/reference-data.js';
import { REFERENCE_READ_QUERIES } from '../src/system-admin/reference-data.queries.js';

test('referencias limitan consultas y escrituras al laboratorio sintético',async()=>{
  const previous={...process.env};
  const calls:{sql:string;args:unknown[]}[]=[];
  let duplicate=false;
  const c={query:async(sql:string,args:unknown[])=>{calls.push({sql,args});return sql.includes('id<>?')&&duplicate?[{id:2}]:[];},
    execute:async(sql:string,args:unknown[])=>{calls.push({sql,args});return {};}};
  const writer={transaction:async(fn:(connection:typeof c)=>Promise<unknown>)=>fn(c)};
  const reader={select:async(sql:string)=>{assert.ok(REFERENCE_READ_QUERIES.includes(sql));return [];}};
  const service=new ReferenceDataService(reader as never,writer as never);
  try {
    Object.assign(process.env,{NODE_ENV:'test',DB_HOST:'127.0.0.1',DB_PORT:'3339',DB_NAME:'delivery_qa',
      DB_USER:'fixture-read',DB_WRITE_USER:'fixture-write',DB_WRITE_PASSWORD_FILE:'fixture',REFERENCE_WRITES_ENABLED:'true'});
    await service.list('documents');
    await service.save('documents',undefined,{code:'QA',name:'Documento sintético',is_enabled:'1'});
    assert.ok(calls.at(-1)?.sql.startsWith('INSERT INTO identification_documents'));
    await service.save('issues',undefined,{code:'Prueba QA',title_en:'Test',title_es:'Prueba',is_enabled:'1',sort_order:'0'});
    assert.equal(calls.at(-1)?.args[0],'prueba_qa');
    await assert.rejects(()=>service.save('denominations',undefined,{name:'Prueba',value:'0',type:'bill'}),BadRequestException);
    duplicate=true;
    await assert.rejects(()=>service.save('documents',undefined,{code:'QA',name:'Prueba'}),ConflictException);
    process.env.REFERENCE_WRITES_ENABLED='false';
    await assert.rejects(()=>service.toggle('documents','1'),ServiceUnavailableException);
  } finally {
    for(const k of Object.keys(process.env))if(!(k in previous))delete process.env[k];
    Object.assign(process.env,previous);
  }
});
