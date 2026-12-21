import test from 'node:test';
import assert from 'node:assert/strict';
import {BadRequestException} from '@nestjs/common';
import {exportFilter,exportRows,OrderExportService} from '../src/orders/order-export.js';

test('filtros de exportación admiten solo fechas reales y estados PHP',()=>{
 assert.deepEqual(exportFilter('2026-01-01','2026-01-31','pending'),['2026-01-01','2026-01-31','pending']);
 for(const args of [['2026-02-30','2026-03-01','pending'],['2026-02-01','2026-01-01','pending'],['2026-01-01','2026-01-02','cancelled']])
  assert.throws(()=>exportFilter(...args as [string,string,string]),BadRequestException);
});
test('exportación agrupa productos y conserva dirección y cargo del helper PHP',()=>{
 const rows=exportRows([{id:2,address_id:1,address_name:'Casa',hno:'1',society:'Calle',landmark:'Parque',area:'Centro',pincode:'0',
  user_name:'Cliente',user_mobile:'QA-MOVIL',total:'12.00',base_value:'5.00',area_charge:'4.00',cou_amt:'0.00',currency:'COP',status:'pending'}],
  [{order_id:2,product_name:'Producto',variant_label:'Unidad',quantity:2}]);
 assert.equal(rows[0]!.customer_name,'Casa');assert.equal(rows[0]!.customer_address,'1,Calle,Parque,Centro-0');
 assert.equal(rows[0]!.customer_mobile,'QA-MOVIL');
 assert.equal(rows[0]!.product_name,'Producto (Unidad) ×2');assert.equal(rows[0]!.delivery_charge,'4.00 COP');
});
test('consulta usa parámetros y evita consultar productos sin pedidos',async()=>{
 const calls:unknown[][]=[];const db={select:async(_sql:string,args:unknown[])=>{calls.push(args);return [];}};
 const service=new OrderExportService(db as never);
 assert.deepEqual(await service.list('2026-01-01','2026-01-31','completed'),[]);
 assert.deepEqual(calls,[['2026-01-01','2026-01-31','completed']]);
});
