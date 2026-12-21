import test from 'node:test';
import assert from 'node:assert/strict';
import { activeDiscount } from '../src/mobile/mobile-orders.service.js';

test('descuento móvil respeta vigencia, estado y desempate PHP', () => {
  const rows = [
    { id: 1, status: 1, starts_on: '2025-01-01', ends_on: null, percent: 10 },
    { id: 2, status: 1, starts_on: '2025-03-01', ends_on: '2025-03-15', percent: 12.5 },
    { id: 3, status: 1, starts_on: '2025-03-01', ends_on: null, percent: 25 },
    { id: 4, status: 0, starts_on: '2025-03-15', percent: 90 },
    { id: 5, status: 1, starts_on: '2025-03-16', percent: 80 },
    { id: 6, status: 1, variant_id: 7, starts_on: '2025-03-15', percent: 99 },
  ];
  assert.equal(activeDiscount(rows, '2025-03-15'), 25);
  assert.equal(activeDiscount(rows, '2025-02-01'), 10);
  assert.equal(activeDiscount(rows, '2024-12-31'), 0);
  assert.equal(activeDiscount([rows[1]!], '2025-03-15'), 13);
});
