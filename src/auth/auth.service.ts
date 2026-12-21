import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common'
import { compare, hashSync } from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { AdminRepository } from './admin.repository.js'
import { digest, equalTokens, SessionStore } from './session-store.js'
import type { AdminRow, Role, Session } from './auth.types.js'

function validRole(role: number): role is Role { return [1, 2, 3, 4, 5].includes(role) }
const unauthorized = () => new UnauthorizedException('Credenciales o sesión inválidas')

@Injectable()
export class AuthService {
  private readonly dummy = hashSync(randomBytes(32).toString('hex'), 12)
  private readonly attempts = new Map<string, { count: number; until: number }>()
  private window = { count: 0, until: 0 }

  constructor(private readonly admins: AdminRepository, private readonly sessions: SessionStore) {}

  async login(username: string, password: string, address: string, previous = '') {
    const now = Date.now()
    if (this.window.until <= now) this.window = { count: 0, until: now + 15 * 60 * 1000 }
    const window = this.window
    for (const [key, value] of this.attempts) if (value.until <= now) this.attempts.delete(key)
    // The local relay shares one socket address across independent users.
    // Never derive trust from client-supplied forwarding headers.
    const key = digest(JSON.stringify([address, username.trim().normalize('NFKC').toLowerCase()]))
    const attempt = this.attempts.get(key) ?? { count: 0, until: now + 15 * 60 * 1000 }
    if (window.count >= 200 || attempt.count >= 10 || (!this.attempts.has(key) && this.attempts.size >= 1000)) {
      throw new HttpException('Intenta de nuevo más tarde', HttpStatus.TOO_MANY_REQUESTS)
    }
    attempt.count++
    window.count++
    this.attempts.set(key, attempt)
    let rows: AdminRow[]
    try {
      rows = await this.admins.findByUsername(username.trim())
    } catch (error) {
      attempt.count--
      window.count--
      throw error
    }
    const row = rows.length === 1 ? rows[0] : undefined
    const hash = row && /^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$/.test(row.password) ? row.password : this.dummy
    const matches = Buffer.byteLength(password, 'utf8') <= 72 && await compare(password, hash)
    if (!matches || !row || hash === this.dummy || row.status !== 1 || !validRole(row.rol_id)) throw unauthorized()
    attempt.count--
    window.count--
    if (previous) this.sessions.revoke(previous)
    return this.sessions.create({ principal: { id: row.id, role: row.rol_id }, fingerprint: digest(row.password) })
  }

  async validate(token: string): Promise<Session> {
    const session = this.sessions.get(token)
    if (!session) throw unauthorized()
    const rows = await this.admins.findById(session.principal.id)
    const row = rows[0]
    if (!row || row.status !== 1 || !validRole(row.rol_id) || row.rol_id !== session.principal.role || !equalTokens(digest(row.password), session.fingerprint)) {
      this.sessions.revoke(token)
      throw unauthorized()
    }
    return session
  }

  revoke(token: string) { this.sessions.revoke(token) }
}
