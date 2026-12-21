import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { FinanceService, rechargeInput, reportDates } from '../src/finance/finance.service.js';
import { FINANCE_QUERIES as Q } from '../src/finance/finance-queries.js';

test('validar recarga se bloquea antes de iniciar escrituras sin integración contable',async()=>{
  let called=false;
  const writer={transaction:async()=>{called=true;}};
  const service=new FinanceService(undefined as unknown as ConstructorParameters<typeof FinanceService>[0],
    writer as unknown as ConstructorParameters<typeof FinanceService>[1]);
  await assert.rejects(()=>service.decide(1,{rider_id:2,status:'Validado'}),ConflictException);
  assert.equal(called,false);
});

test('reporte incluye productos agregados cuando existe la tabla opcional',async()=>{
  for(const exists of [false,true]){
    let queried=false;
    const db={select:async(sql:string)=>{
      if(sql===Q.financeTimezone)return [{timezone:'America/Bogota'}];
      if(sql===Q.productTableExists)return [{present:exists?1:0}];
      if(sql===Q.reportProducts){queried=true;return [{product_name:'Producto de prueba',qty:'3',revenue:'12.50'}];}
      return [];
    }};
    const service=new FinanceService(db as unknown as ConstructorParameters<typeof FinanceService>[0],
      undefined as unknown as ConstructorParameters<typeof FinanceService>[1]);
    const report=await service.reports();
    assert.equal(queried,exists);
    assert.deepEqual(report.products,exists?[{name:'Producto de prueba',count:3,revenue:'12.50'}]:[]);
  }
});
test('report dates follow configured calendar and seven-day boundary',()=>{
  assert.deepEqual(reportDates('America/Bogota',new Date('2026-01-01T03:00:00Z')),{today:'2025-12-31',weekAgo:'2025-12-24'});
  assert.deepEqual(reportDates('Asia/Kolkata',new Date('2025-12-31T20:00:00Z')),{today:'2026-01-01',weekAgo:'2025-12-25'});
  assert.throws(()=>reportDates('invalid-zone'));
});
test('recharge decisions accept only explicit states and positive rider references',()=>{
  assert.deepEqual(rechargeInput({rider_id:'2',status:'Validado'}),{rider:2,status:'Validado'});
  for(const v of [null,{}, {rider_id:0,status:'Validado'},{rider_id:1,status:'Activo'},{rider_id:1,status:'Validado',amount:1}])
    assert.throws(()=>rechargeInput(v),BadRequestException);
});
