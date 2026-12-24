import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { NestExpressApplication } from '@nestjs/platform-express'
import { AppModule } from './app.module.js'
import { AppConfig } from './config/app-config.js'
import { configureApp } from './bootstrap.js'
import { logStartup } from './observability/request-observability.js'

async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false, abortOnError: false })
  app.disable('x-powered-by')
  configureApp(app)
  app.useBodyParser('json', { limit: '8kb' })
  app.enableShutdownHooks()
  await app.listen(app.get(AppConfig).settings.port, '127.0.0.1')
  logStartup('ready')
}

main().catch(() => { logStartup('failed'); process.exitCode = 1 })
