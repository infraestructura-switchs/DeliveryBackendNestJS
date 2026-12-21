import { Injectable } from '@nestjs/common'
import { readFileSync } from 'node:fs'

export type Settings = {
  port: number
  db: { host: string; port: number; database: string; user: string; password: string }
  origins: string[]
  secureCookie: boolean
}

function required(env: NodeJS.ProcessEnv, key: string) {
  const value = env[key]?.trim()
  if (!value) throw new Error(`Configuración requerida: ${key}`)
  return value
}

function portNumber(value: string, name: string) {
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Puerto inválido: ${name}`)
  return port
}

export function loadSettings(env: NodeJS.ProcessEnv): Settings {
  if (!['development', 'test'].includes(env.NODE_ENV ?? '')) throw new Error('Entorno local inválido')
  const origins = required(env, 'ALLOWED_ORIGINS').split(',').map(s => s.trim())
  for (const origin of origins) {
    const url = new URL(origin)
    if (url.origin !== origin || !['127.0.0.1', 'localhost'].includes(url.hostname) || !['http:', 'https:'].includes(url.protocol)) {
      throw new Error('Origen local inválido')
    }
  }
  const secure = required(env, 'COOKIE_SECURE')
  if (!['true', 'false'].includes(secure)) throw new Error('Configuración de cookie inválida')
  if (origins.some(origin => origin.startsWith('https:')) && secure !== 'true') throw new Error('HTTPS requiere cookie segura')
  const host = required(env, 'DB_HOST')
  if ((host !== 'switches-delivery-local-db-1') && !(env.NODE_ENV === 'test' && host === '127.0.0.1' && ((env.DB_PORT === '3337' && env.DB_NAME === 'delivery_test') || (env.DB_PORT === '3338' && env.DB_NAME === 'delivery_test') || (env.DB_PORT === '3339' && env.DB_NAME === 'delivery_qa')))) throw new Error('Destino de base fuera del laboratorio')
  const password = readFileSync(required(env, 'DB_PASSWORD_FILE'), 'utf8').trim()
  if (!password) throw new Error('Secreto de base vacío')
  return {
    port: portNumber(required(env, 'PORT'), 'PORT'), origins, secureCookie: secure === 'true',
    db: { host, port: portNumber(required(env, 'DB_PORT'), 'DB_PORT'),
      database: required(env, 'DB_NAME'), user: required(env, 'DB_USER'), password },
  }
}

@Injectable()
export class AppConfig {
  readonly settings = loadSettings(process.env)
}
