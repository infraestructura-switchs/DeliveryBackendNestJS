import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { institutionalHtml, SystemSettingsService } from '../src/system-settings/settings.service.js';
import { SETTINGS_QUERIES as Q } from '../src/system-settings/settings.queries.js';

test('contenido institucional conserva formato y neutraliza atributos y etiquetas activas',()=>{
  assert.equal(institutionalHtml('<p>Hola <strong>mundo</strong></p>'),'<p>Hola <strong>mundo</strong></p>');
  const safe=institutionalHtml('<img src=x onerror=alert(1)><script>alert(1)</script>');
  assert.ok(!safe.includes('<img')&&!safe.includes('<script'));
});

test('identificadores de monedas y pagos se pueden serializar',async()=>{
  const db={select:async(sql:string)=>sql===Q.currencyTable?[{present:1n}]:
    sql===Q.currencies?[{id:2n,currency_code:'XXX'}]:sql===Q.paymentPublic?[{id:3n,img:null}]:[]};
  const service=new SystemSettingsService(db as never,{} as never,{} as never);
  const currencies=await service.currencies(),payments=await service.payments();
  assert.equal(currencies[0]?.id,2);
  assert.doesNotThrow(()=>JSON.stringify({currencies,payments}));
});
