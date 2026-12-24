import 'reflect-metadata'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { Body, Controller, Get, HttpCode, HttpException, Param, Post, type INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import type { NestExpressApplication } from '@nestjs/platform-express'
import request from 'supertest'
import { configureApp } from '../src/bootstrap.js'
import { logTransaction, recordDatabaseReadFailure } from '../src/observability/request-observability.js'

const sentinel = 'synthetic-sensitive-marker'
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
@Controller('api/obs-test')
class ObservabilityFixtureController {
  @Get('status/:n')
  status(@Param('n') value: string) {
    if (value === '500') throw new Error(sentinel)
    throw new HttpException(sentinel, Number(value))
  }

  @Post('private/:field')
  @HttpCode(200)
  async record(@Body() value: { slow?: boolean }) {
    await delay(value.slow ? 35 : 4)
    logTransaction('rolled_back', { errno: 1213, sql: sentinel, message: sentinel })
    logTransaction('retry_deadlock', { errno: 1213, code: sentinel })
    logTransaction('committed')
    return { ok: true }
  }

  @Get('database')
  database() {
    logTransaction('rollback_failed', { errno: 2013, sql: sentinel })
    throw new HttpException(sentinel, 503)
  }

  @Get('database-read')
  databaseRead() {
    recordDatabaseReadFailure({ errno: 1366, sql: sentinel })
    throw new HttpException(sentinel, 503)
  }
}

let app: INestApplication
before(async () => {
  const module = await Test.createTestingModule({ controllers: [ObservabilityFixtureController] }).compile()
  const express = module.createNestApplication<NestExpressApplication>({ logger: false })
  configureApp(express)
  express.useBodyParser('json', { limit: '8kb' })
  await express.init()
  app = express
})
after(async () => { await app?.close() })

test('concurrent request headers and transaction events have isolated server IDs without sensitive values', async t => {
  const spy = (key: 'info' | 'warn' | 'error') => t.mock.method(console, key, () => {})
  const calls = [spy('info'), spy('warn'), spy('error')]
  const incoming = 'aaaaaaaa-aaaa-4aaa-9aaa-aaaaaaaaaaaa'
  const headers = { Cookie: `session=${sentinel}`, Authorization: `Bearer ${sentinel}`,
    'X-Session-Token': sentinel, 'X-Api-Secret': sentinel }
  const endpoint = `/api/obs-test/private/${sentinel}?query=${sentinel}`
  const responses = await Promise.all([
    request(app.getHttpServer()).post(endpoint).set(headers).set('X-Request-ID', incoming).send({ slow: true, password: sentinel }).expect(200),
    request(app.getHttpServer()).post(endpoint).set(headers).set('X-Request-ID', sentinel.repeat(40)).send({ slow: false, privateField: sentinel }).expect(200),
  ])
  const ids = responses.map(r => String(r.headers['x-request-id']))
  const logs = calls.flatMap(method => method.mock.calls.map(call => String(call.arguments[0])))
  assert.equal(new Set(ids).size, 2)
  for (const response of responses) {
    assert.match(String(response.headers['x-request-id']), uuid)
    assert.notEqual(response.headers['x-request-id'], incoming)
    assert.match(String(response.headers['access-control-expose-headers']), /X-Request-ID/)
    assert.equal(response.headers['access-control-allow-origin'], undefined)
  }
  assert.equal(logs.length, 8)
  assert.ok(logs.every(log => !log.includes(sentinel) && !log.includes(incoming)))
  const events = logs.map(log => JSON.parse(log))
  for (const [index, id] of ids.entries()) {
    const traffic = events.filter(event => event.event === 'http_request' && event.requestId === id)
    assert.equal(traffic.length, 1)
    assert.equal(traffic[0].route, '/api/obs-test/private/:field')
    assert.equal(traffic[0].status, 200)
    assert.equal(traffic[0].inboundRequestId, index === 0 ? 'replaced' : 'invalid')
    const stages = events.filter(event => event.event === 'transaction' && event.requestId === id)
    assert.equal(stages.length, 3)
    assert.deepEqual(stages.map(event => event.stage).sort(), ['committed', 'retry_deadlock', 'rolled_back'])
    assert.equal(stages.find(event => event.stage === 'retry_deadlock').code, 'DB_DEADLOCK')
  }
})

test('JSON parser failures are correlated before routing', async t => {
  const logger = t.mock.method(console, 'warn', () => {})
  const response = await request(app.getHttpServer()).post('/api/obs-test/private/input')
    .set('Content-Type', 'application/json').send(`{"field":"${sentinel}`).expect(400)
  assert.match(String(response.headers['x-request-id']), uuid)
  const logs = logger.mock.calls.map(call => String(call.arguments[0]))
  assert.equal(logs.length, 1)
  assert.ok(!logs[0]?.includes(sentinel))
  const event = JSON.parse(logs[0] ?? '{}')
  assert.equal(event.requestId, response.headers['x-request-id'])
  assert.equal(event.category, 'validation')
  assert.equal(event.route, 'unmatched')
})

test('HTTP and database failures preserve generic response bodies and expose safe diagnostic categories', async t => {
  const spy = (key: 'info' | 'warn' | 'error') => t.mock.method(console, key, () => {})
  const calls = [spy('info'), spy('warn'), spy('error')]
  const categories = [[400, 'validation'], [401, 'authentication'], [403, 'authorization'],
    [409, 'conflict'], [500, 'internal'], [503, 'persistence'], [404, 'not_found']] as const
  for (const [status, category] of categories) {
    const path = status === 503 ? '/api/obs-test/database' :
      status === 404 ? `/api/${sentinel}` : `/api/obs-test/status/${status}`
    const response = await request(app.getHttpServer()).get(path).expect(status)
    const logs = calls.flatMap(method => method.mock.calls.map(call => String(call.arguments[0])))
    assert.deepEqual(Object.keys(response.body).sort(), ['message', 'statusCode'])
    assert.ok(!String(response.body.message).includes(sentinel))
    assert.ok(logs.every(log => !log.includes(sentinel)))
    const event = logs.map(log => JSON.parse(log)).find(entry =>
      entry.event === 'http_request' && entry.requestId === response.headers['x-request-id'])
    assert.equal(event?.category, category)
    assert.equal(event?.method, 'GET')
    assert.equal(event?.status, status)
    if (status === 404) assert.equal(event.route, 'unmatched')
    if (status === 503) assert.ok(logs.some(log => JSON.parse(log).code === 'DB_CONNECTION'))
  }
})

test('database read diagnostics emit one event with allowlisted classification', async t => {
  const logger = t.mock.method(console, 'error', () => {})
  const response = await request(app.getHttpServer()).get('/api/obs-test/database-read').expect(503)
  const logs = logger.mock.calls.map(call => String(call.arguments[0]))
  assert.equal(logs.length, 1)
  assert.ok(!logs[0]?.includes(sentinel))
  const event = JSON.parse(logs[0] ?? '{}')
  assert.equal(event.requestId, response.headers['x-request-id'])
  assert.equal(event.category, 'persistence')
  assert.equal(event.code, 'DB_CONSTRAINT')
})
