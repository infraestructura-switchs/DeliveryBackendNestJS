import test from 'node:test';
import assert from 'node:assert/strict';
import { CatalogService } from '../src/catalog/catalog.service.js';
import { NOTIFICATION_IMAGE, NOTIFICATION_TEMPLATES } from '../src/catalog/notification-templates.js';

test('notificación local conserva condición y contenido sin transporte externo', async () => {
  const previous = process.env.CATALOG_NOTIFICATION_MODE;
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  process.env.CATALOG_NOTIFICATION_MODE = 'local';
  const calls: { query: string; values: unknown[] }[] = [];
  const connection = {
    execute: async (query: string, values: unknown[]) => { calls.push({ query, values }); },
  };
  const service = new CatalogService({} as never, {} as never, {} as never) as unknown as {
    notify: (connection: unknown, product: unknown, operation: 'create' | 'update') => Promise<void>;
  };
  try {
    await service.notify(connection, { snoti: 0, pname: 'synthetic' }, 'create');
    assert.equal(calls.length, 0);
    for (const operation of ['create', 'update'] as const) {
      await service.notify(connection, { snoti: 1, pname: 'synthetic' }, operation);
      const call = calls.at(-1)!;
      const template = NOTIFICATION_TEMPLATES[operation];
      assert.match(call.query, /INSERT\s+INTO\s+noti/i);
      assert.deepEqual(call.values, [
        template.title.replace('{product}', 'synthetic'),
        template.msg.replace('{product}', 'synthetic'),
        NOTIFICATION_IMAGE,
      ]);
    }
    assert.equal(calls.length, 2);
    process.env.CATALOG_NOTIFICATION_MODE = 'disabled';
    await assert.rejects(service.notify(connection, { snoti: 1, pname: 'synthetic' }, 'create'));
    assert.equal(calls.length, 2);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previous === undefined) delete process.env.CATALOG_NOTIFICATION_MODE;
    else process.env.CATALOG_NOTIFICATION_MODE = previous;
  }
});
