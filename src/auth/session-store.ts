import { Injectable, UnauthorizedException } from '@nestjs/common'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Session } from './auth.types.js'

export const SESSION_MS = 30 * 60 * 1000
export const SESSION_COOKIE = 'delivery_session'
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const randomToken = () => randomBytes(32).toString('base64url')

export function equalTokens(a: string, b: string) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

@Injectable()
export class SessionStore {
  private readonly sessions = new Map<string, Session>()

  create(session: Omit<Session, 'csrf' | 'expires'>) {
    const now = Date.now()
    for (const [key, entry] of this.sessions) if (entry.expires <= now) this.sessions.delete(key)
    if (this.sessions.size >= 1000) throw new UnauthorizedException('No se pudo iniciar sesión')
    const token = randomToken()
    const entry: Session = { ...session, csrf: randomToken(), expires: now + SESSION_MS }
    this.sessions.set(digest(token), entry)
    return { token, entry }
  }

  get(token: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined
    const key = digest(token)
    const entry = this.sessions.get(key)
    if (!entry || entry.expires <= Date.now()) { this.sessions.delete(key); return undefined }
    return entry
  }

  revoke(token: string) { this.sessions.delete(digest(token)) }
}
