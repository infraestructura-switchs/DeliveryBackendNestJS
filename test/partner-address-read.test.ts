import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { PARTNER_QUERIES } from '../src/clients-allies/partner-queries.js';

test('la lectura de direcciones conserva el ámbito del cliente y su ciudad', () => {
  const query = PARTNER_QUERIES.clientAddresses;
  assert.match(query, /LEFT JOIN city c ON c\.city_id = a\.city_id/);
  assert.match(query, /c\.city_name/);
  assert.match(query, /WHERE a\.uid = \?/);
});

test('el listado conserva documento de identificación y relación del PHP', () => {
  assert.match(PARTNER_QUERIES.clients, /LEFT JOIN identification_documents/);
  assert.match(PARTNER_QUERIES.clients, /identification_number/);
  assert.match(PARTNER_QUERIES.clients, /id_doc_label/);
});
