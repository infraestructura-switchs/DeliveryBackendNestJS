import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadSettings, AppConfig } from '../src/config/app-config.js'
import { ReadDatabase } from '../src/database/read-database.js'
import { PARTNER_QUERIES } from '../src/clients-allies/partner-queries.js'

test('configuración restringe destinos y cookies', () => {
  const dir = mkdtempSync(join(tmpdir(), 'delivery-test-'))
  const file = join(dir, 'secret')
  writeFileSync(file, 'synthetic-only')
  const env = { NODE_ENV: 'test', PORT: '3000', DB_HOST: 'switches-delivery-local-db-1', DB_PORT: '3306',
    DB_NAME: 'synthetic', DB_USER: 'reader', DB_PASSWORD_FILE: file, ALLOWED_ORIGINS: 'http://127.0.0.1:5173', COOKIE_SECURE: 'false' }
  try {
    assert.equal(loadSettings(env).port, 3000)
    assert.throws(() => loadSettings({ ...env, DB_HOST: 'example.invalid' }))
    assert.throws(() => loadSettings({ ...env, ALLOWED_ORIGINS: 'https://127.0.0.1:5173' }))
    assert.throws(() => loadSettings({ ...env, ALLOWED_ORIGINS: 'http://example.invalid' }))
    assert.throws(() => loadSettings({ ...env, PORT: '0' }))
  } finally { unlinkSync(file); rmdirSync(dir) }
})

test('el repositorio rechaza SQL fuera de la lista antes de conectar', async () => {
  const config = { settings: { db: { host: '127.0.0.1', port: 1, database: 'test', user: 'test', password: 'test' } } } as AppConfig
  const db = new ReadDatabase(config)
  try {
    for (const sql of ['DELETE FROM admin', 'SELECT 1 INTO OUTFILE ?', 'SELECT 1; SELECT 2', 'SELECT SLEEP(1)']) {
      await assert.rejects(() => db.select(sql), /Consulta no autorizada/)
    }
  } finally { await db.onApplicationShutdown() }
})

test('la lista de cajas de aliados permanece autorizada aunque comparta clave con delivery boxes', async () => {
  const config = { settings: { db: { host: '127.0.0.1', port: 1, database: 'test', user: 'test', password: 'test' } } } as AppConfig
  const db = new ReadDatabase(config)
  try {
    await assert.rejects(() => db.select(PARTNER_QUERIES.boxes), /Base de datos no disponible/)
  } finally { await db.onApplicationShutdown() }
})
