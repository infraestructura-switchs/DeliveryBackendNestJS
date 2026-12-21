import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { hashSync } from 'bcryptjs';
import { MobileAuthService, MobileLoginLimiter } from '../src/mobile/mobile-auth.js';
import { MobileDatabase } from '../src/mobile/mobile-database.js';

test('mobile login limiter expires and clears independently', () => {
  const limiter = new MobileLoginLimiter();
  for (let i = 0; i < 8; i++) limiter.check('a', 100);
  assert.throws(() => limiter.check('a', 100));
  limiter.check('b', 100);
  limiter.check('a', 60101);
  limiter.clear('a');
  limiter.check('a', 60101);
});

test('mobile session stores a digest and rejects cross-kind and invalid passwords', async () => {
  const calls: { sql: string; values: unknown[] }[] = [];
  const password = hashSync('synthetic-test-password', 4);
  const pool = { query: async (sql: string, values: unknown[]) => {
    calls.push({ sql, values });
    if (sql.startsWith('SELECT u.id')) return [{ user_id: 7, profile_id: 9, password }];
    if (sql.startsWith('SELECT s.user_id')) return [];
    return {};
  } };
  const db = { connectionPool: () => pool } as unknown as MobileDatabase;
  const auth = new MobileAuthService(db);
  await assert.rejects(auth.login('client', { mobile: 'test', password: 'wrong' }, 'peer'));
  const session = await auth.login('client', { mobile: 'test', password: 'synthetic-test-password' }, 'peer');
  const insert = calls.find(c => c.sql.startsWith('INSERT'));
  assert.ok(insert);
  assert.equal(insert.values[0], createHash('sha256').update(session.token).digest('hex'));
  assert.ok(!insert.values.includes(session.token));
  await assert.rejects(auth.authenticate('rider', 'Bearer ' + session.token));
  await assert.rejects(auth.authenticate('client', 'Bearer malformed'));
  assert.ok(calls[0]?.sql.includes('u.rol_id=0'));
});

test('mobile database refuses unconfigured or non-lab targets', () => {
  const db = new MobileDatabase();
  if (process.env.DELIVERY_MOBILE_LAB !== 'enabled' || process.env.MOBILE_DB_HOST !== 'delivery-manual-db') {
    assert.throws(() => db.connectionPool());
  }
});
