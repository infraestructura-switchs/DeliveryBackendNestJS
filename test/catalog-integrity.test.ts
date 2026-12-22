import test from 'node:test';
import assert from 'node:assert/strict';
import { ConflictException } from '@nestjs/common';
import { CatalogService, type CatalogKind } from '../src/catalog/catalog.service.js';

// The fake connection verifies query ordering. Database behavior is covered
// separately in the isolated MariaDB lab.
function service(dependencies: string[]) {
  const queries: string[] = [];
  const connection = {
    async execute(sql: string) {
      queries.push(sql);
      if (sql.includes('FOR UPDATE')) return [{ id: 1 }];
      if (sql.startsWith('SELECT')) return dependencies.some(d => sql.includes(d)) ? [{ id: 1 }] : [];
      return { affectedRows: 1 };
    },
  };
  const writer = { transaction: async (fn: (c: typeof connection) => Promise<void>) => fn(connection) };
  const instance = new CatalogService(
    undefined as unknown as ConstructorParameters<typeof CatalogService>[0],
    writer as unknown as ConstructorParameters<typeof CatalogService>[1],
    undefined as unknown as ConstructorParameters<typeof CatalogService>[2],
  );
  return { instance, queries };
}

test('catalog blocks deletion of referenced records without deleting history', async () => {
  const original = { ...process.env };
  Object.assign(process.env, { NODE_ENV: 'test', CATALOG_WRITES_ENABLED: 'true',
    DB_HOST: '127.0.0.1', DB_PORT: '3337', DB_NAME: 'delivery_test',
    DB_USER: 'reader', DB_WRITE_USER: 'writer', DB_WRITE_PASSWORD_FILE: 'test-only' });
  try {
  const cases: [CatalogKind, string][] = [
    ['products', 'product_stock_move'],
    ['products', 'order_products'],
    ['categories', 'subcategory'],
    ['categories', 'FROM product WHERE'],
    ['subcategories', 'FROM product WHERE'],
  ];
  for (const [kind, dependency] of cases) {
    const { instance, queries } = service([dependency]);
    // Product removal is guarded by the isolated-lab configuration.
    await assert.rejects(instance.remove(kind, 1), ConflictException);
    assert.equal(queries.some(sql => sql.startsWith('DELETE')), false);
  }
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key];
    Object.assign(process.env, original);
  }
});

test('unreferenced taxonomy can still be deleted', async () => {
  for (const kind of ['categories', 'subcategories'] as const) {
    const { instance, queries } = service([]);
    await instance.remove(kind, 1);
    assert.equal(queries.some(sql => sql.startsWith('DELETE')), true);
  }
});
