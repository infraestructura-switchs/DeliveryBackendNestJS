import test from 'node:test';
import assert from 'node:assert/strict';
import {BadRequestException} from '@nestjs/common';
import {settingsValues} from '../src/system-settings/settings.service.js';

const base={currency:'TEST',timezone:'America/Bogota',o_min:0,tax:0,title:'Prueba',maintaince:0,
  privacy_policy:'',about_us:'',contact_us:'',terms:'',default_city_id:0,order_city_ids:[]};
const operational={rider_max_open_orders:3,sla_pending_min:15,sla_asignado_min:10,sla_processing_min:45,rider_presence_stale_min:5};
test('configuración operativa valida enteros positivos y conserva compatibilidad sin campos',()=>{
  assert.equal(settingsValues(base).operational,undefined);
  assert.deepEqual(settingsValues({...base,operational}).operational,[3,15,10,45,5]);
  for(const value of [null,{}, {...operational,sla_pending_min:0},{...operational,extra:1}])
    assert.throws(()=>settingsValues({...base,operational:value}),BadRequestException);
});
