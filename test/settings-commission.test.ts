import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { settingsValues, SystemSettingsService } from '../src/system-settings/settings.service.js';
import { READ_QUERIES } from '../src/database/read-queries.js';
import { SETTINGS_QUERIES } from '../src/system-settings/settings.queries.js';

const base={currency:'TEST',timezone:'America/Bogota',o_min:0,tax:0,title:'Prueba',maintaince:0,
  privacy_policy:'',about_us:'',contact_us:'',terms:'',default_city_id:0,order_city_ids:[]};
test('lecturas de configuración operativa y comisión están autorizadas',()=>{
  const allowed=Object.values(READ_QUERIES);
  for(const query of [SETTINGS_QUERIES.operationalValues,SETTINGS_QUERIES.commissionValues,SETTINGS_QUERIES.commissionAudit])
    assert.ok(allowed.includes(query));
});
test('comisión exige porcentajes válidos que sumen cien',()=>{
  assert.deepEqual(settingsValues({...base,commission:{rider:75.5,admin:24.5,note:''}}).commission,{rider:75.5,admin:24.5,note:''});
  for(const commission of [{rider:80,admin:30},{rider:-1,admin:101},{rider:'NaN',admin:20},null])
    assert.throws(()=>settingsValues({...base,commission}),BadRequestException);
});
test('cambio de comisión registra actor y valores previos en la transacción',async()=>{
  const calls:{sql:string,args:unknown[]}[]=[];
  const writer={transaction:async(fn:(c:unknown)=>Promise<unknown>)=>fn({execute:async(sql:string,args:unknown[]=[])=>{
    calls.push({sql,args});
    if(sql.startsWith('SELECT id,privacy_policy FROM setting')||sql.startsWith('SELECT id,privacy_policy,about_us'))return [{id:1}];
    if(sql.includes("column_name IN"))return [{},{ }];
    if(sql.includes("table_name='setting_commission_audit'"))return [{present:1}];
    if(sql.startsWith('SELECT delivery_rider_pct'))return [{delivery_rider_pct:80,delivery_admin_pct:20}];
    if(sql.startsWith('SELECT username,rol_id,status FROM admin'))return [{username:'admin@example.invalid',rol_id:1,status:1}];
    if(sql.startsWith('SELECT id,email,rol_id,status FROM users'))return [{id:19n,email:'admin@example.invalid',rol_id:1,status:1}];
    return [];
  }})};
  const service=new SystemSettingsService({} as never,writer as never,{} as never);
  await service.updateSettings({...base,commission:{rider:75,admin:25,note:'Prueba'}},{},9);
  const audit=calls.find(c=>c.sql.startsWith('INSERT INTO setting_commission_audit'));
  assert.deepEqual(audit?.args,[19,80,75,20,25,'Prueba']);
  await assert.rejects(()=>service.updateSettings({...base,commission:{rider:75,admin:25}},{},undefined),BadRequestException);
});
test('sin tabla de auditoría no se modifica comisión',async()=>{
  const calls:string[]=[];
  const writer={transaction:async(fn:(c:unknown)=>Promise<unknown>)=>fn({execute:async(sql:string)=>{
    calls.push(sql);
    if(sql.startsWith('SELECT id,privacy_policy,about_us'))return [{id:1}];
    if(sql.includes("column_name IN"))return [{},{}];
    if(sql.startsWith('SELECT delivery_rider_pct'))return [{delivery_rider_pct:80,delivery_admin_pct:20}];
    return [{present:0}];
  }})};
  const service=new SystemSettingsService({} as never,writer as never,{} as never);
  await assert.rejects(()=>service.updateSettings({...base,commission:{rider:75,admin:25}},{},9),ServiceUnavailableException);
  assert.ok(!calls.some(sql=>/^(UPDATE|INSERT)/.test(sql)));
});
