import test from 'node:test';
import assert from 'node:assert/strict';
import { cashMethod, orderTotalCents, settlement } from '../src/finance/mobile-cash.js';
import { signature } from '../src/mobile/mobile-delivery.service.js';

test('redondeo decimal de PHP y cambio de efectivo',()=>{
  assert.equal(orderTotalCents('12.345000'),1235n);
  assert.deepEqual(settlement('100.000000','105',true),{total:'100.00',received:'105.00',change:'5.00',kept:'100.00'});
  assert.throws(()=>settlement('100','99.99',true));
  assert.throws(()=>settlement('100','101',false));
  assert.equal(cashMethod('Contra entrega'),true);
  assert.equal(cashMethod('Transferencia'),false);
});
test('la firma exige PNG válido y tamaño acotado',()=>{
  assert.throws(()=>signature('data:image/png;base64,AAAA'));
  assert.throws(()=>signature('data:image/jpeg;base64,AAAA'));
  assert.throws(()=>signature(''));
});
