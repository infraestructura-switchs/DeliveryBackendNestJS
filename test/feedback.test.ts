import test from 'node:test';
import assert from 'node:assert/strict';
import { FeedbackService } from '../src/feedback/feedback.service.js';
import { FEEDBACK_LIST } from '../src/feedback/feedback.queries.js';

test('feedback devuelve solo las columnas del listado PHP y conserva el orden descendente', async () => {
  let query = '';
  const rows = [{ id: 7, user_name: 'Cliente sintético', user_mobile: '000000', rate: 5, msg: 'Comentario de prueba' }];
  const db = { select: async (sql: string) => { query = sql; return rows; } } as never;
  const result = await new FeedbackService(db).list();
  assert.equal(query, FEEDBACK_LIST);
  assert.match(query, /LEFT JOIN client c ON c\.id=f\.uid/);
  assert.match(query, /ORDER BY f\.id DESC/);
  assert.deepEqual(result, rows);
  assert.equal(Object.keys(result[0]!).sort().join(','), 'id,msg,rate,user_mobile,user_name');
});
