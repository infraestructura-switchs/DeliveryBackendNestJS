import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { READ_QUERIES } from '../src/database/read-queries.js';
import { CATALOG_QUERIES } from '../src/database/f07b-queries.js';
import { ORDER_QUERIES } from '../src/orders/order-queries.js';

test('catalog and order reads are registered in the exact read allowlist', () => {
  const allowed = new Set(Object.values(READ_QUERIES));
  for (const [module, queries] of Object.entries({catalog: CATALOG_QUERIES, orders: ORDER_QUERIES})) {
    for (const [name, sql] of Object.entries(queries)) {
      assert.ok(allowed.has(sql), module + '.' + name + ' is not registered');
      assert.match(sql.trimStart(), /^SELECT\b/i, module + '.' + name + ' is not a SELECT');
    }
  }
});
