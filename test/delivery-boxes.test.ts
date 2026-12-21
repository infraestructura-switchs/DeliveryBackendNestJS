import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { DeliveryBoxesService, boxTypeName, deliveryBoxValues } from '../src/delivery-boxes/delivery-boxes.service.js';
import { safeDeliveryBoxImageReference } from '../src/delivery-boxes/delivery-box-media.service.js';

test('tipos y cajas validan los campos reales del formulario PHP', () => {
  assert.equal(boxTypeName({ name: 'Caja sintética' }), 'Caja sintética');
  assert.deepEqual(deliveryBoxValues({ length: '20', height: 10, delivery_box_type: '2' }), [20, 10, 'No', 2]);
  assert.throws(() => boxTypeName({ name: '' }), BadRequestException);
  assert.throws(() => boxTypeName({ name: 'tipo', status: 'Activo' }), BadRequestException);
  assert.throws(() => deliveryBoxValues({ length: '1.5', height: 2, cold_load: 'No', delivery_box_type: 1 }), BadRequestException);
  assert.throws(() => deliveryBoxValues({ length: 1, height: 2, cold_load: 'maybe', delivery_box_type: 1 }), BadRequestException);
  assert.throws(() => deliveryBoxValues({ length: 1, height: 2, cold_load: 'No', delivery_box_type: 1, status: 'Inactivo' }), BadRequestException);
});

test('referencias de imágenes solo permiten los directorios usados por el PHP', () => {
  assert.equal(safeDeliveryBoxImageReference('cat/box.png'), 'cat/box.png');
  assert.equal(safeDeliveryBoxImageReference('uploads/delivery_box/box-1.jpg'), 'uploads/delivery_box/box-1.jpg');
  for (const value of ['../secret.png', 'uploads/other/box.png', 'product/item.png', 'cat/a..png', null])
    assert.throws(() => safeDeliveryBoxImageReference(value));
});

test('CRUD conserva la baja suave de cajas y el borrado PHP de tipos', async t => {
  const old={...process.env};
  Object.assign(process.env,{NODE_ENV:'test',DB_HOST:'127.0.0.1',DB_PORT:'3337',DB_NAME:'delivery_test',
    DB_USER:'reader',DB_WRITE_USER:'writer',DB_WRITE_PASSWORD_FILE:'fixture'});
  t.after(()=>{for(const key of ['NODE_ENV','DB_HOST','DB_PORT','DB_NAME','DB_USER','DB_WRITE_USER','DB_WRITE_PASSWORD_FILE']){
    if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}});
  const statements: string[] = [];
  const connection = { execute: async (sql: string) => {
    statements.push(sql);
    if (sql.startsWith('SELECT delivery_box_type_id,image_path')) return [{delivery_box_type_id:2,image_path:null}];
    if (sql.startsWith('SELECT delivery_box_type_id FROM delivery_box_type')) return [{ delivery_box_type_id: 2 }];
    if (sql.startsWith('SELECT delivery_box_id FROM delivery_box')) return [{ delivery_box_id: 8 }];
    return { affectedRows: 1 };
  } };
  const writer = { transaction: async (operation: (c: typeof connection) => Promise<unknown>) => operation(connection) } as never;
  const read = {} as never;
  const media = { save: async (_file: unknown, update: boolean) => update ? 'uploads/delivery_box/synthetic.png' : 'cat/synthetic.png',
    removeCreated: async () => undefined } as never;
  const service = new DeliveryBoxesService(read, writer, media);
  await service.createType({ name: 'Caja sintética' });
  await service.updateType(2, { name: 'Caja sintética editada' });
  await service.removeType(2);
  await service.saveBox({ length: 20, height: 10, cold_load: 'No', delivery_box_type: 2 }, { originalname: 'box.png', size: 1, buffer: Buffer.from('x') });
  await service.saveBox({ length: 20, height: 10, cold_load: 'Sí', delivery_box_type: 2 }, { originalname: 'box.png', size: 1, buffer: Buffer.from('x') }, 8);
  await service.removeBox(8);
  assert.ok(statements.some(sql => sql.startsWith('DELETE FROM delivery_box_type')));
  assert.ok(statements.some(sql => sql.includes("SET status='Inactivo' WHERE delivery_box_id=?")));
  assert.ok(!statements.some(sql => sql.includes("SET status='Inactivo',updated_at")));
  assert.ok(statements.some(sql => sql.includes("VALUES (?,?,?,?,'Activo',?,NOW(),NOW())")));
  assert.ok(statements.some(sql => sql.includes("catimg=?,updated_at=NOW()")));
});
