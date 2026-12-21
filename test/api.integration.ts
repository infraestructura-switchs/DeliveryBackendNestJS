import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { Test } from '@nestjs/testing'
import type { INestApplication } from '@nestjs/common'
import { ServiceUnavailableException } from '@nestjs/common'
import { hashSync } from 'bcryptjs'
import request from 'supertest'
import { AppModule } from '../src/app.module.js'
import { AppConfig } from '../src/config/app-config.js'
import { ReadDatabase } from '../src/database/read-database.js'
import { configureApp } from '../src/bootstrap.js'
import { SessionStore } from '../src/auth/session-store.js'

const origin = 'http://127.0.0.1:5173'
const hash = hashSync('synthetic-password', 4)
const users = [1, 2, 3, 4].map(role => ({ id: role, rol_id: role, status: 1, password: hash }))
let fail = false
let empty = false
const queries: string[] = []
const db = {
  async select(sql: string, values: unknown[] = []) {
    queries.push(sql)
    if (fail) throw new ServiceUnavailableException()
    if (sql.includes('FROM admin WHERE username')) return users.filter(u => String(u.id) === values[0])
    if (sql.includes('FROM admin WHERE id')) return users.filter(u => u.id === values[0])
    if (sql.includes('FROM rate_city')) return empty ? [] : [
      { base_value: '12345.678900', additional: null, start_date: '2025-01-01', end_date: null, city_name: 'Ciudad sintética', status: 'Activo' },
      { base_value: '0.000000', additional: '1.250000', start_date: null, end_date: null, city_name: null, status: 'Inactivo' },
    ]
    return [1]
  },
}
let app: INestApplication
before(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AppConfig).useValue({ settings: { origins: [origin], secureCookie: false } })
    .overrideProvider(ReadDatabase).useValue(db).compile()
  app = module.createNestApplication({ logger: false })
  configureApp(app)
  await app.init()
})
after(async () => { await app?.close() })

async function login(role: number) {
  const response = await request(app.getHttpServer()).post('/api/session').set('Origin', origin)
    .send({ username: String(role), password: 'synthetic-password' }).expect(200)
  const cookies = response.headers['set-cookie'] as unknown as string[]
  assert.ok(cookies[0]?.includes('HttpOnly'))
  assert.ok(cookies[0]?.includes('SameSite=Strict'))
  return { cookie: cookies[0]!.split(';')[0]!, csrf: response.body.csrf as string }
}

test('opciones de nuevo pedido requieren permiso de lectura de pedidos',async()=>{
  await request(app.getHttpServer()).get('/api/orders/form-options').expect(401);
  const admin=await login(1);
  await request(app.getHttpServer()).get('/api/orders/form-options').set('Cookie',admin.cookie).expect(200);
  await request(app.getHttpServer()).post('/api/orders/delivery-quote').set('Cookie',admin.cookie)
    .set('Origin',origin).send({cityId:'1',address:''}).expect(403);
  const restricted=await login(2);
  await request(app.getHttpServer()).get('/api/orders/form-options').set('Cookie',restricted.cookie).expect(403);
});

test('acceso anónimo, entradas inválidas y origen denegado', async () => {
  await request(app.getHttpServer()).get('/api/rates/cities').expect(401)
  await request(app.getHttpServer()).post('/api/session').send({ username: '1', password: 'synthetic-password' }).expect(403)
  await request(app.getHttpServer()).post('/api/session').set('Origin', origin)
    .send({ username: '1', password: 'synthetic-password', role: 1 }).expect(400)
  await request(app.getHttpServer()).post('/api/session').set('Origin', origin)
    .send({ username: '1', password: 'Q0xxxxxxx' }).expect(401)
})

test('roles permitidos conservan decimales, NULL y orden; otros roles se deniegan', async () => {
  for (const role of [1, 3]) {
    const { cookie } = await login(role)
    const response = await request(app.getHttpServer()).get('/api/rates/cities').set('Cookie', cookie).expect(200)
    assert.deepEqual(response.body.map((r: { serial: number }) => r.serial), [1, 2])
    assert.equal(response.body[0].baseValue, '12345.678900')
    assert.equal(response.body[0].additional, null)
    assert.equal(response.body[0].published, true)
    assert.equal(response.body[1].city, null)
    assert.equal(response.body[1].published, false)
    await request(app.getHttpServer()).get('/api/rates/cities?role=1').set('Cookie', cookie).expect(400)
    await request(app.getHttpServer()).get('/api/rates/cities?cityId=2').set('Cookie', cookie).expect(400)
    await request(app.getHttpServer()).get('/api/rates/cities/2').set('Cookie', cookie).expect(404)
    await request(app.getHttpServer()).post('/api/rates/cities').set('Cookie', cookie).set('Origin', origin).expect(403)
    await request(app.getHttpServer()).patch('/api/rates/cities/2').set('Cookie', cookie).set('Origin', origin).expect(404)
    await request(app.getHttpServer()).delete('/api/rates/cities/2').set('Cookie', cookie).set('Origin', origin).expect(403)
  }
  for (const role of [2, 4]) {
    const { cookie } = await login(role)
    await request(app.getHttpServer()).get('/api/rates/cities').set('Cookie', cookie).expect(403)
  }
})

test('vacío, cierre de sesión y revocación tras cambio de rol', async () => {
  const { cookie, csrf } = await login(1)
  empty = true
  const response = await request(app.getHttpServer()).get('/api/rates/cities').set('Cookie', cookie).expect(200)
  assert.deepEqual(response.body, [])
  empty = false
  await request(app.getHttpServer()).delete('/api/session').set('Cookie', cookie).set('Origin', origin).expect(403)
  await request(app.getHttpServer()).delete('/api/session').set('Cookie', cookie).set('Origin', 'http://127.0.0.1:9999').set('X-CSRF-Token', csrf).expect(403)
  await request(app.getHttpServer()).delete('/api/session').set('Cookie', cookie).set('Origin', origin).set('X-CSRF-Token', 'Q0xxxxxxx').expect(403)
  await request(app.getHttpServer()).delete('/api/session').set('Cookie', cookie).set('Origin', origin).set('X-CSRF-Token', csrf).expect(204)
  await request(app.getHttpServer()).get('/api/session').set('Cookie', cookie).expect(401)
  const other = await login(3)
  users[2]!.status = 0
  await request(app.getHttpServer()).get('/api/rates/cities').set('Cookie', other.cookie).expect(401)
  users[2]!.status = 1
})

test('la rotación invalida la sesión anterior y la caducidad deniega acceso', async () => {
  const first = await login(1)
  const rotated = await request(app.getHttpServer()).post('/api/session').set('Origin', origin).set('Cookie', first.cookie)
    .send({ username: '1', password: 'synthetic-password' }).expect(200)
  const cookie = (rotated.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!
  assert.notEqual(cookie, first.cookie)
  await request(app.getHttpServer()).get('/api/session').set('Cookie', first.cookie).expect(401)
  const token = cookie.slice(cookie.indexOf('=') + 1)
  const entry = app.get(SessionStore).get(token)
  assert.ok(entry)
  entry.expires = Date.now() - 1
  await request(app.getHttpServer()).get('/api/session').set('Cookie', cookie).expect(401)
})

test('intentos fallidos se limitan sin revelar detalles', async () => {
  for (let i = 0; i < 10; i++) {
    await request(app.getHttpServer()).post('/api/session').set('Origin', origin)
      .send({ username: 'missing', password: 'Q0xxxxxxx' }).expect(401)
  }
  await request(app.getHttpServer()).post('/api/session').set('Origin', origin)
    .send({ username: 'missing', password: 'Q0xxxxxxx' }).expect(429)
  // Una cuenta independiente conserva acceso aunque comparta el relay.
  await request(app.getHttpServer()).post('/api/session').set('Origin', origin)
    .send({ username: '1', password: 'synthetic-password' }).expect(200)
})

test('fallos de conexión se devuelven sin detalles y consultas sólo de lectura', async () => {
  fail = true
  try {
    const response = await request(app.getHttpServer()).get('/api/health').expect(503)
    assert.deepEqual(response.body, { statusCode: 503, message: 'Servicio no disponible' })
  } finally { fail = false }
  assert.ok(queries.every(sql => /^\s*SELECT\b/i.test(sql) && !sql.includes(';')))
})
