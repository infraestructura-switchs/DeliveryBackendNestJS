import test from 'node:test';
import assert from 'node:assert/strict';
import { retryRolledBackOrderDeadlock } from '../src/orders/order-deadlock-retry.js';

test('retries a confirmed deadlock and returns the committed result', async () => {
  let calls = 0;
  const result = await retryRolledBackOrderDeadlock(async () => {
    if (++calls < 3) throw Object.assign(new Error(), { code: 'ER_LOCK_DEADLOCK', errno: 1213 });
    return calls;
  });
  assert.equal(result, 3);
});

test('does not retry unknown outcomes or other database errors', async () => {
  for (const error of [new Error(), Object.assign(new Error(), { code: 'ER_LOCK_WAIT_TIMEOUT', errno: 1205 })]) {
    let calls = 0;
    await assert.rejects(retryRolledBackOrderDeadlock(async () => { calls++; throw error; }), e => e === error);
    assert.equal(calls, 1);
  }
});

test('bounds retries on repeated deadlocks', async () => {
  let calls = 0;
  await assert.rejects(retryRolledBackOrderDeadlock(async () => {
    calls++;
    throw Object.assign(new Error(), { code: 'ER_LOCK_DEADLOCK', errno: 1213 });
  }));
  assert.equal(calls, 3);
});
