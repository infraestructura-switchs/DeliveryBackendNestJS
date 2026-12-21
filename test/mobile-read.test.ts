import test from 'node:test';
import assert from 'node:assert/strict';
import { MobileReadService } from '../src/mobile/mobile-read.service.js';
import { MobileDatabase } from '../src/mobile/mobile-database.js';
import { MobileAuthService } from '../src/mobile/mobile-auth.js';

test('mobile order lookup uses authenticated ownership and hides missing records', async () => {
  const calls: { sql: string; values: unknown[] }[] = [];
  const pool = { query: async (sql: string, values: unknown[]) => {
    calls.push({ sql, values });
    return [];
  } };
  const auth = { authenticate: async () => ({ user_id: 12, profile_id: 34 }) } as unknown as MobileAuthService;
  const db = { connectionPool: () => pool } as unknown as MobileDatabase;
  const reads = new MobileReadService(db, auth);
  await assert.rejects(reads.order('client', 'Bearer test', '9'));
  assert.ok(calls[0]?.sql.includes('uid=?'));
  assert.deepEqual(calls[0]?.values, [9, 34]);
  await assert.rejects(reads.order('rider', 'Bearer test', '9'));
  assert.ok(calls[1]?.sql.includes('rid=?'));
  assert.deepEqual(calls[1]?.values, [9, 34]);
});

test('mobile catalog rejects invalid pagination before querying', async () => {
  const auth = { authenticate: async () => ({ profile_id: 1 }) } as unknown as MobileAuthService;
  const db = { connectionPool: () => { throw new Error('unexpected query'); } } as unknown as MobileDatabase;
  const reads = new MobileReadService(db, auth);
  await assert.rejects(reads.products('Bearer test', { limit: '-1' }));
  await assert.rejects(reads.products('Bearer test', { offset: '100001' }));
});
