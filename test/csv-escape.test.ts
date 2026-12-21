import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/catalog/csv.js';

test('CSV conserva escapes de comillas compatibles con fgetcsv', () => {
  const slash = String.fromCharCode(92);
  for (const n of [1, 3, 5]) {
    const field = 'a' + slash.repeat(n) + '"b';
    const csv = '"' + field + '",c\n';
    assert.deepEqual(parseCsv(Buffer.from(csv)), [[field, 'c']]);
  }
  for (const n of [0, 2, 4]) {
    const field = 'a' + slash.repeat(n);
    const csv = '"' + field + '",c\n';
    assert.deepEqual(parseCsv(Buffer.from(csv)), [[field, 'c']]);
  }
});

test('CSV conserva comillas dobles y rechaza campos sin cierre', () => {
  assert.deepEqual(parseCsv(Buffer.from('"a""b",c\r\n')), [['a"b', 'c']]);
  assert.throws(() => parseCsv(Buffer.from('"sin cierre,c\n')));
});
