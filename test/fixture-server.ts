// Test runner only. Excluded from the Docker image and production compilation.
import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { hashSync } from 'bcryptjs'
import { readFileSync } from 'node:fs'
import { AppModule } from '../src/app.module.js'
import { AppConfig } from '../src/config/app-config.js'
import { ReadDatabase } from '../src/database/read-database.js'
import { configureApp } from '../src/bootstrap.js'

async function run() {
  if (process.env.NODE_ENV !== 'test' || !process.argv[2]) throw new Error('Test runner only')
  const rows = process.env.FIXTURE_EMPTY === '1' ? [] : JSON.parse(readFileSync(process.argv[2], 'utf8')) as unknown[]
  const hash = hashSync('synthetic-password', 4)
  const users = [1, 2, 3, 4].map(role => ({ id: role, rol_id: role, status: 1, password: hash }))
  const db = { async select(sql: string, values: unknown[] = []) {
    if (sql.includes('FROM admin WHERE username')) return users.filter(u => String(u.id) === values[0])
    if (sql.includes('FROM admin WHERE id')) return users.filter(u => u.id === values[0])
    if (sql.includes('FROM rate_city')) return rows
    if (sql === 'SELECT 1') return [1]
    throw new Error('Unexpected test query')
  } }
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AppConfig).useValue({ settings: { origins: ['http://127.0.0.1:5173','http://127.0.0.1:5197'], secureCookie: false } })
    .overrideProvider(ReadDatabase).useValue(db).compile()
  const app = module.createNestApplication({ logger: false })
  configureApp(app)
  await app.listen(0, '127.0.0.1')
  const address = app.getHttpServer().address() as { port: number }
  process.stdout.write('READY ' + address.port + '\n')
  process.on('SIGTERM', () => { void app.close().finally(() => process.exit(0)) })
}
run().catch((error: unknown) => {
  const reason = error instanceof Error ? error.message : 'unknown error'
  process.stderr.write('Test fixture failed: ' + reason + '\n')
  process.exitCode = 1
})
