import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { SystemMediaService } from '../src/system-media/system-media.service.js';
import { SystemMediaController } from '../src/system-media/system-media.controller.js';
import { SystemTemplatesService } from '../src/system-templates/system-templates.service.js';
import { TransactionOutcomeUnknown } from '../src/database/rate-write-database.js';

function chunk(type: string, data: Buffer): Buffer {
  const name = Buffer.from(type);
  const body = Buffer.concat([name, data]);
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, body, checksum]);
}

function image() {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  const buffer = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from([0, 0, 0, 0, 0]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return { originalname: 'synthetic.png', size: buffer.length, buffer };
}

async function removeTemporary(dir: string) {
  if (path.dirname(dir) !== path.resolve(tmpdir()) || !path.basename(dir).startsWith('f09b-media-')) {
    throw new Error('Directorio temporal inesperado');
  }
  await rm(dir, { recursive: true, force: true });
}

test('media local valida, lee y elimina únicamente archivos creados', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'f09b-media-'));
  const previous = process.env.CATALOG_STORAGE_DIR;
  process.env.CATALOG_STORAGE_DIR = root;
  try {
    const media = new SystemMediaService();
    const file = image();
    const ref = await media.save('banner', file);
    const result = await media.read(ref);
    assert.deepEqual(result.buffer, file.buffer);
    assert.equal(result.contentType, 'image/png');
    await assert.rejects(media.read('../synthetic.png'));
    await assert.rejects(media.save('banner', { ...file, buffer: Buffer.from('invalid') }));
    await media.removeCreated(ref);
    await assert.rejects(media.read(ref));
  } finally {
    if (previous === undefined) delete process.env.CATALOG_STORAGE_DIR;
    else process.env.CATALOG_STORAGE_DIR = previous;
    await removeTemporary(root);
  }
});

test('media no sigue directorios enlazados', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'f09b-media-'));
  const target = await mkdtemp(path.join(tmpdir(), 'f09b-media-'));
  const previous = process.env.CATALOG_STORAGE_DIR;
  process.env.CATALOG_STORAGE_DIR = root;
  try {
    await symlink(target, path.join(root, 'system'), 'junction');
    const media = new SystemMediaService();
    await assert.rejects(media.save('banner', image()));
  } finally {
    if (previous === undefined) delete process.env.CATALOG_STORAGE_DIR;
    else process.env.CATALOG_STORAGE_DIR = previous;
    for (const dir of [root, target]) await removeTemporary(dir);
  }
});

test('media deniega lectura sin permiso antes de abrir el archivo', async () => {
  let reads = 0;
  const media = { read: async () => { reads++; } } as never;
  const policy = { allows: () => false } as never;
  const controller = new SystemMediaController(media, policy);
  await assert.rejects(controller.image('banner', 'synthetic.png', {} as never, {} as never));
  assert.equal(reads, 0);
});

test('una confirmación incierta conserva el archivo para reconciliación', async () => {
  let removed = 0;
  const media = {
    save: async () => 'synthetic-reference',
    removeCreated: async () => { removed++; },
  } as never;
  const writer = { transaction: async () => { throw new TransactionOutcomeUnknown(); } } as never;
  const service = new SystemTemplatesService({} as never, writer, media);
  await assert.rejects(service.create('synthetic', 'synthetic', image()), TransactionOutcomeUnknown);
  assert.equal(removed, 0);
});

test('un fallo confirmado retira el archivo nuevo', async () => {
  let removed = 0;
  const media = {
    save: async () => 'synthetic-reference',
    removeCreated: async () => { removed++; },
  } as never;
  const failure = new Error('synthetic failure');
  const writer = { transaction: async () => { throw failure; } } as never;
  const service = new SystemTemplatesService({} as never, writer, media);
  await assert.rejects(service.create('synthetic', 'synthetic', image()), failure);
  assert.equal(removed, 1);
});
