import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { loadSettings } from '../src/config/app-config.js';

const base = {
  NODE_ENV: 'test', DB_HOST: '127.0.0.1', DB_PORT: '3339',
  DB_NAME: 'delivery_qa', DB_USER: 'qa_read', DB_PASSWORD_FILE: fileURLToPath(import.meta.url),
  ALLOWED_ORIGINS: 'http://127.0.0.1:5174', COOKIE_SECURE: 'false', PORT: '3101',
};
test('only explicit isolated database tuples are accepted in test mode', () => {
  for (const [port, name] of [['3337','delivery_test'], ['3338','delivery_test'], ['3339','delivery_qa']]) {
    assert.doesNotThrow(() => loadSettings({...base, DB_PORT: port, DB_NAME: name}));
  }
  for (const change of [
    {NODE_ENV: 'development'}, {NODE_ENV: 'production'}, {DB_HOST: '192.0.2.1'},
    {DB_PORT: '3306'}, {DB_NAME: 'other'}, {DB_PORT: '3338', DB_NAME: 'delivery_qa'},
  ]) assert.throws(() => loadSettings({...base, ...change}));
});
