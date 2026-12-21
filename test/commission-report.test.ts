import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { CommissionReportService, commissionDateRange, commissionReportRows } from '../src/finance/commission-report.js';
import { FINANCE_QUERIES as Q } from '../src/finance/finance-queries.js';
import type { ReadDatabase } from '../src/database/read-database.js';

test('commission report validates inclusive calendar dates', () => {
  assert.deepEqual(commissionDateRange('2026-02-01', '2026-02-28'), ['2026-02-01', '2026-02-28']);
  for (const [from, to] of [['2026-02-30', '2026-03-01'], ['2026-03-01', '2026-02-01'], ['', '2026-02-01']]) {
    assert.throws(() => commissionDateRange(from, to), BadRequestException);
  }
});

test('commission report groups posted amounts and resolves numeric payment titles', () => {
  const result = commissionReportRows([
    { created_at: '2026-01-01', order_id: 9007199254740993n, order_code: 'A', rider_name: 'R', payment_method: '2', amount: '10.25' },
    { created_at: '2026-01-02', order_id: 2, order_code: null, rider_name: null, payment_method: '2', amount: '2.50' },
    { created_at: '2026-01-02', order_id: 3, order_code: null, rider_name: null, payment_method: 'Otro', amount: '1' },
  ], [{ id: 2, title: 'Efectivo' }]);
  assert.equal(result.items[0]?.orderId, '9007199254740993');
  assert.equal(result.total, 13.75);
  assert.deepEqual(result.byMethod, [{ method: 'Efectivo', amount: 12.75 }, { method: 'Otro', amount: 1 }]);
});

test('commission report uses the allowlisted query with bound dates', async () => {
  const calls: { sql: string; values: readonly unknown[] }[] = [];
  const db = { select: async (sql: string, values: readonly unknown[]) => { calls.push({ sql, values }); return []; } } as unknown as ReadDatabase;
  await new CommissionReportService(db).report('2026-01-01', '2026-01-31');
  assert.deepEqual(calls, [
    { sql: Q.commissionReport, values: ['2026-01-01 00:00:00', '2026-01-31 23:59:59'] },
    { sql: Q.commissionPaymentTitles, values: [] },
  ]);
});
