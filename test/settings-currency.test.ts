import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { SystemSettingsService, settingsValues } from '../src/system-settings/settings.service.js';
import { SETTINGS_QUERIES } from '../src/system-settings/settings.queries.js';

const base={currency:'TEST',timezone:'America/Bogota',o_min:0,tax:0,title:'Prueba',maintaince:0,
  privacy_policy:'',about_us:'',contact_us:'',terms:'',default_city_id:0,order_city_ids:[]};
test('configuración serializa enteros de MariaDB sin perder precisión',async()=>{
  const db={select:async(sql:string)=>sql===SETTINGS_QUERIES.settingsPublic?
    [{id:1n,default_city_id:2n,order_city_ids:9007199254740993n,logo:null,favicon:null}]:[]};
  const result=await new SystemSettingsService(db as never,{} as never,{} as never).settings();
  assert.ok(result);
  assert.equal(JSON.parse(JSON.stringify(result)).order_city_ids,'9007199254740993');
});
test('moneda acepta identificador positivo opcional',()=>{
  assert.equal(settingsValues(base).currencyId,undefined);
  assert.equal(settingsValues({...base,currency_id:7}).currencyId,7);
  for(const id of [0,-1,'bad',null])assert.throws(()=>settingsValues({...base,currency_id:id}),BadRequestException);
});
test('selección usa símbolo del catálogo y actualiza id solo si existe columna',async()=>{
  for(const hasColumn of [true,false]){
    const calls:{sql:string,args:unknown[]}[]=[];
    const writer={transaction:async(fn:(c:unknown)=>Promise<unknown>)=>fn({execute:async(sql:string,args:unknown[]=[])=>{
      calls.push({sql,args});
      if(sql.startsWith('SELECT id,privacy_policy,about_us'))return [{id:1}];
      if(sql.startsWith('SELECT currency_symbol'))return [{currency_symbol:'¤'}];
      if(sql.includes("column_name='currency_id'"))return hasColumn?[{column_name:'currency_id'}]:[];
      return [];
    }})};
    const service=new SystemSettingsService({} as never,writer as never,{} as never);
    await service.updateSettings({...base,currency_id:7});
    assert.equal(calls.some(c=>c.sql.startsWith('UPDATE setting SET currency_id=')),hasColumn);
    const update=calls.find(c=>c.sql.startsWith('UPDATE setting SET currency='));
    assert.ok(update);
    assert.equal(update.args[0],'¤');
  }
});
