import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { CashRegisterService, cashFilters, cashSession } from '../src/finance/cash-register.js';
import { FINANCE_QUERIES as Q } from '../src/finance/finance-queries.js';
import type { ReadDatabase } from '../src/database/read-database.js';

test('cash filters preserve inclusive days, rider and pending approval', () => {
  assert.deepEqual(cashFilters('2026-01-01', '2026-01-31', '7', 'pending_approval'),
    ['2026-01-01 00:00:00', '2026-01-31 23:59:59', 7, 7, 'pending_approval', 'pending_approval']);
  assert.throws(() => cashFilters('2026-01-31', '2026-01-01', '', ''), BadRequestException);
  assert.throws(() => cashFilters('2026-01-01', '2026-01-31', '', 'unknown'), BadRequestException);
  assert.doesNotMatch(Q.cashSessions, /WHERE\s+WHERE/i);
  assert.equal((Q.cashSession.match(/\?/g) ?? []).length, 1);
});
test('cash session preserves nullable values and large ids', () => {
  const result = cashSession({ id: 9007199254740993n, rider_id: 1, opening_float: '12.50', counted_cash: null });
  assert.equal(result.id, '9007199254740993');
  assert.equal(result.openingFloat, 12.5);
  assert.equal(result.countedCash, null);
});
test('cash detail rejects absent sessions and missing tables', async () => {
  const missing = { select: async () => [{ present: 0 }] } as unknown as ReadDatabase;
  await assert.rejects(() => new CashRegisterService(missing).detail(1), ServiceUnavailableException);
  const absent = { select: async (sql: string) => sql === Q.cashTables ? [{ present: 2 }] : [] } as unknown as ReadDatabase;
  await assert.rejects(() => new CashRegisterService(absent).detail(1), NotFoundException);
});
test('cash list includes global held and counts for returned sessions', async () => {
  const db = { select: async (sql: string) => {
    if (sql === Q.cashTables) return [{ present: 2 }];
    if (sql === Q.cashSessions) return [{ id: 1, status: 'open' }, { id: 2, status: 'pending_approval' }];
    if (sql === Q.cashHeldTotal) return [{ t: '20.50' }];
    return [];
  } } as unknown as ReadDatabase;
  const result = await new CashRegisterService(db).list('2026-01-01', '2026-01-31', '', '');
  assert.equal(result.openCount, 1);
  assert.equal(result.pendingCount, 1);
  assert.equal(result.heldTotal, 20.5);
});
