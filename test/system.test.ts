import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { homeValues } from '../src/system-home/home.service.js';
import { couponValues } from '../src/system-coupons/coupon.service.js';
import { settingsValues,paymentValues } from '../src/system-settings/settings.service.js';
import { systemImageUrl } from '../src/system-media/system-media.controller.js';

test('system forms validate references and legacy integer values',()=>{
  assert.deepEqual(homeValues({title:'Sintético',cid:'2',sid:'3',status:'1'}),['Sintético',2,3,1]);
  assert.throws(()=>homeValues({title:'x',cid:0,sid:1,status:1}),BadRequestException);
  const coupon={ccode:'TEST',ctitle:'Prueba',cdate:'2026-02-28',cdesc:'',cvalue:'10',minamt:0,cstatus:1};
  assert.equal(couponValues(coupon)[4],'10');
  for(const bad of [{...coupon,cdate:'2026-02-30'},{...coupon,cvalue:'1.5'},{...coupon,ccode:''}])
    assert.throws(()=>couponValues(bad),BadRequestException);
});
test('settings preserve secrets unless explicitly replaced and reject invalid zones',()=>{
  const s={currency:'TEST',timezone:'UTC',o_min:0,tax:0,title:'Sintético',maintaince:0,privacy_policy:'',
    about_us:'',contact_us:'',terms:'',default_city_id:2,order_city_ids:[1],secrets:{one_key:'',r_hash:'synthetic'}};
  const v=settingsValues(s);assert.deepEqual(v.cities,[1,2]);assert.deepEqual(v.secrets,{r_hash:'synthetic'});
  assert.throws(()=>settingsValues({...s,timezone:'invalid-zone'}),BadRequestException);
  assert.throws(()=>settingsValues({...s,secrets:{unexpected:'x'}}),BadRequestException);
  assert.deepEqual(paymentValues({credentialTitle:'test',credentialValue:'synthetic',status:1}),['test','synthetic',1]);
});
test('only managed image references become same-origin URLs',()=>{
  assert.equal(systemImageUrl('system/banner/00000000-0000-4000-8000-000000000000.png'),
    '/api/system-media/banner/00000000-0000-4000-8000-000000000000.png');
  for(const ref of ['../x.png','https://example.invalid/a.png','system/banner/../x.png','banner/file.png',null])assert.equal(systemImageUrl(ref),null);
});
