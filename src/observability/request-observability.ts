import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import type { Request, Response, NextFunction } from 'express'

const methods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
// Only the registered Express route template is eligible. Never use req.url,
// originalUrl, baseUrl, parameters, query, fields from an Error, or user headers.
const routeTemplate = /^\/api(?:\/[a-zA-Z0-9_-]+|\/:[a-zA-Z0-9_]+)*(?:\.json)?\/?$/
const requestIdFormat = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
type IdDisposition = 'absent' | 'replaced' | 'invalid'
type Category = 'validation' | 'authentication' | 'authorization' | 'not_found' |
  'conflict' | 'rate_limit' | 'communication' | 'persistence' | 'internal'
type TechnicalCode = 'HTTP_RESULT' | 'HTTP_BAD_INPUT' | 'HTTP_UNAUTHENTICATED' |
  'HTTP_FORBIDDEN' | 'HTTP_NOT_FOUND' | 'HTTP_CONFLICT' | 'HTTP_RATE_LIMIT' |
  'HTTP_UNAVAILABLE' | 'HTTP_INTERNAL' | 'HTTP_REJECTED' | 'HTTP_ABORTED' |
  'DB_DEADLOCK' | 'DB_LOCK_TIMEOUT' | 'DB_DUPLICATE' | 'DB_CONSTRAINT' |
  'DB_CONNECTION' | 'DB_UNKNOWN' | 'DB_COMMITTED'
type Failure = { category: Category; code: TechnicalCode }
type Context = { id: string; persistenceCode?: TechnicalCode; failure?: Failure }
const storage = new AsyncLocalStorage<Context>()

function environment() {
  switch (process.env.NODE_ENV) {
    case 'test': return 'test'
    case 'development': return 'development'
    case 'production': return 'production'
    default: return 'local'
  }
}

type TransactionStage = 'begin_failed' | 'committed' | 'rolled_back' | 'rollback_failed' |
  'commit_uncertain' | 'retry_deadlock' | 'acquire_failed'
type Event = {
  event: 'http_request'; requestId: string; method: string; route: string
  status: number; durationMs: number; result: 'responded' | 'aborted'
  inboundRequestId: IdDisposition; category?: Category; code: TechnicalCode
} | {
  event: 'transaction'; requestId?: string; stage: TransactionStage
  category: 'persistence'; code: TechnicalCode
} | {
  event: 'startup'; result: 'ready' | 'failed'
}

function write(level: 'info' | 'warn' | 'error', event: Event) {
  const json = JSON.stringify({ time: new Date().toISOString(), level, service: 'delivery-admin',
    environment: environment(), ...event })
  if (level === 'error') console.error(json)
  else if (level === 'warn') console.warn(json)
  else console.info(json)
}

function inboundDisposition(id: string | string[] | undefined): IdDisposition {
  // Treat every inbound ID as untrusted. Even a well-formed one is replaced.
  if (id === undefined) return 'absent'
  return typeof id === 'string' && id.length === 36 && requestIdFormat.test(id) ? 'replaced' : 'invalid'
}

function classifyHttp(status: number): Failure {
  if (status === 400 || status === 413 || status === 415 || status === 422)
    return { category: 'validation', code: 'HTTP_BAD_INPUT' }
  if (status === 401) return { category: 'authentication', code: 'HTTP_UNAUTHENTICATED' }
  if (status === 403) return { category: 'authorization', code: 'HTTP_FORBIDDEN' }
  if (status === 404) return { category: 'not_found', code: 'HTTP_NOT_FOUND' }
  if (status === 409) return { category: 'conflict', code: 'HTTP_CONFLICT' }
  if (status === 429) return { category: 'rate_limit', code: 'HTTP_RATE_LIMIT' }
  if (status === 502 || status === 503 || status === 504)
    return { category: 'communication', code: 'HTTP_UNAVAILABLE' }
  if (status >= 500) return { category: 'internal', code: 'HTTP_INTERNAL' }
  return { category: 'validation', code: 'HTTP_REJECTED' }
}

export function recordHttpFailure(status: number) {
  const context = storage.getStore()
  if (context) context.failure = classifyHttp(status)
}

function registeredRoute(request: Request): string {
  const template: unknown = request.route?.path
  return typeof template === 'string' && template.length <= 160 && routeTemplate.test(template)
    ? template : 'unmatched'
}

export function correlateRequest(request: Request, response: Response, next: NextFunction) {
  const context: Context = { id: randomUUID() }
  const inboundRequestId = inboundDisposition(request.headers['x-request-id'])
  const started = performance.now()
  const method = methods.has(request.method) ? request.method : 'OTHER'
  response.setHeader('X-Request-ID', context.id)
  response.append('Access-Control-Expose-Headers', 'X-Request-ID')
  let logged = false
  const finish = (aborted: boolean) => {
    if (logged) return
    logged = true
    const status = aborted ? 0 : response.statusCode
    const classified = status >= 400 ? context.failure ?? classifyHttp(status) : undefined
    const persistenceCode = status >= 500 ? context.persistenceCode : undefined
    const category = aborted ? 'communication' :
      persistenceCode ? 'persistence' : classified?.category
    write(status >= 500 ? 'error' : aborted || status >= 400 ? 'warn' : 'info', {
      event: 'http_request', requestId: context.id, method, route: registeredRoute(request),
      status, durationMs: Math.round(performance.now() - started), inboundRequestId,
      result: aborted ? 'aborted' : 'responded', category,
      code: aborted ? 'HTTP_ABORTED' : persistenceCode ?? classified?.code ?? 'HTTP_RESULT',
    })
  }
  response.once('finish', () => finish(false))
  response.once('close', () => finish(!response.writableFinished))
  storage.run(context, next)
}

function databaseCode(error: unknown): TechnicalCode {
  const fields = error as { errno?: number; code?: string } | null | undefined
  switch (fields?.errno) {
    case 1213: return 'DB_DEADLOCK'
    case 1205: return 'DB_LOCK_TIMEOUT'
    case 1062: return 'DB_DUPLICATE'
    case 1264:
    case 1366:
    case 1406:
    case 1451:
    case 1452: return 'DB_CONSTRAINT'
    case 1040:
    case 1042:
    case 2002:
    case 2003:
    case 2006:
    case 2013: return 'DB_CONNECTION'
    default:
      return fields?.code === 'ECONNREFUSED' || fields?.code === 'ECONNRESET' ||
        fields?.code === 'ETIMEDOUT' ? 'DB_CONNECTION' : 'DB_UNKNOWN'
  }
}

export function logTransaction(stage: TransactionStage, error?: unknown) {
  const context = storage.getStore()
  const code = stage === 'committed' ? 'DB_COMMITTED' : databaseCode(error)
  if (context) {
    if (stage === 'committed') delete context.persistenceCode
    else context.persistenceCode = code
  }
  const level = stage === 'committed' ? 'info' :
    stage === 'rolled_back' || stage === 'retry_deadlock' ? 'warn' : 'error'
  write(level, { event: 'transaction', requestId: context?.id, stage, category: 'persistence', code })
}

export function recordDatabaseReadFailure(error: unknown) {
  const context = storage.getStore()
  if (context) context.persistenceCode = databaseCode(error)
}

export function logStartup(result: 'ready' | 'failed') {
  write(result === 'ready' ? 'info' : 'error', { event: 'startup', result })
}
