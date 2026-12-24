import test from 'node:test';
import assert from 'node:assert/strict';
import { RateWriteDatabase, TransactionOutcomeUnknown } from '../src/database/rate-write-database.js';
import { retryRolledBackOrderDeadlock } from '../src/orders/order-deadlock-retry.js';
import { logTransaction } from '../src/observability/request-observability.js';

test('transaction observation follows the actual commit and separates rollback and retry', async t => {
  const events: { event: string; stage: string; code: string }[] = [];
  const capture = (line: unknown) => events.push(JSON.parse(String(line)));
  t.mock.method(console, 'info', capture);
  t.mock.method(console, 'warn', capture);
  t.mock.method(console, 'error', capture);
  const db = Object.create(RateWriteDatabase.prototype) as RateWriteDatabase;
  const deadlock = Object.assign(new Error('sentinel-private'), { errno: 1213, code: 'ER_LOCK_DEADLOCK' });
  let stage: 'success' | 'commit-failure' | 'rollback-failure' = 'success';
  let attempts = 0;
  let releases = 0;
  let rollbacks = 0;
  const connection = {
    beginTransaction: async () => {},
    commit: async () => {
      assert.equal(events.some(e => e.stage === 'committed'), false);
      if (stage === 'commit-failure') throw new Error('sentinel-private');
    },
    rollback: async () => {
      rollbacks++;
      if (stage === 'rollback-failure') throw new Error('sentinel-private');
    },
    release: () => { releases++; },
  };
  Object.defineProperty(db, 'pool', { value: { getConnection: async () => connection } });

  assert.equal(await retryRolledBackOrderDeadlock(
    () => db.transaction(async () => {
      if (++attempts === 1) throw deadlock;
      return 42;
    }),
    error => logTransaction('retry_deadlock', error),
  ), 42);
  assert.deepEqual(events.map(e => e.stage), ['rolled_back', 'retry_deadlock', 'committed']);
  assert.equal(events[0]?.code, 'DB_DEADLOCK');
  assert.equal(events[1]?.code, 'DB_DEADLOCK');
  assert.equal(rollbacks, 1);

  events.length = 0;
  stage = 'commit-failure';
  await assert.rejects(db.transaction(async () => 42), TransactionOutcomeUnknown);
  assert.deepEqual(events.map(e => e.stage), ['commit_uncertain']);

  events.length = 0;
  stage = 'rollback-failure';
  await assert.rejects(db.transaction(async () => { throw deadlock; }), TransactionOutcomeUnknown);
  assert.deepEqual(events.map(e => e.stage), ['rollback_failed']);
  assert.equal(releases, 4);
  assert.doesNotMatch(JSON.stringify(events), /sentinel-private/);
});
