import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { NestExpressApplication } from '@nestjs/platform-express'
import { AppModule } from './app.module.js'
import { AppConfig } from './config/app-config.js'
import { configureApp } from './bootstrap.js'

async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false, abortOnError: false })
  app.disable('x-powered-by')
  app.useBodyParser('json', { limit: '8kb' })
  configureApp(app)
  app.enableShutdownHooks()
  await app.listen(app.get(AppConfig).settings.port, '127.0.0.1')
  console.log('Backend local iniciado')
}

main().catch(() => { console.error('No se pudo iniciar el backend local'); process.exitCode = 1 })
