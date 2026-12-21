import { Injectable, UnauthorizedException, BadRequestException, HttpException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { compare, hash, hashSync } from 'bcryptjs';
import { MobileDatabase } from './mobile-database.js';

export type MobileKind = 'client' | 'rider';
type Identity = { user_id: number | bigint; profile_id: number; password: string };
type SessionIdentity = { user_id: number | bigint; profile_id: number };
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const dummyHash = hashSync(randomBytes(32).toString('hex'), 12); // Timing equalization only.
const denied = () => new UnauthorizedException('Credenciales o sesión inválidas');
const table = (kind: MobileKind) => kind === 'client' ? 'client' : 'rider';

/** Limits are keyed by the socket peer and a digest of the submitted identifier. */
export class MobileLoginLimiter {
  private readonly attempts = new Map<string, { count: number; until: number }>();
  constructor(private readonly maximum = 8) {}
  check(key: string, now = Date.now()): void {
    const entry = this.attempts.get(key);
    if (entry && entry.until > now && entry.count >= this.maximum) throw new HttpException('Demasiados intentos', 429);
    if (this.attempts.size >= 10000) {
      for (const [k, v] of this.attempts) if (v.until <= now) this.attempts.delete(k);
      if (this.attempts.size >= 10000 && !this.attempts.has(key)) throw new HttpException('Demasiados intentos', 429);
    }
    this.attempts.set(key, entry && entry.until > now
      ? { ...entry, count: entry.count + 1 } : { count: 1, until: now + 60000 });
  }
  clear(key: string) { this.attempts.delete(key); }
}

@Injectable()
export class MobileAuthService {
  private readonly limiter = new MobileLoginLimiter();
  private readonly peerLimiter = new MobileLoginLimiter(60);
  constructor(private readonly db: MobileDatabase) {}

  async login(kind: MobileKind, input: { mobile?: unknown; password?: unknown }, peer: string) {
    const login = typeof input?.mobile === 'string' ? input.mobile.trim() : '';
    const password = typeof input?.password === 'string' ? input.password : '';
    const key = digest(peer + '\0' + kind + '\0' + login.toLowerCase());
    this.peerLimiter.check(digest(peer));
    this.limiter.check(key);
    if (!login || login.length > 254 || !password || Buffer.byteLength(password) > 72) throw denied();
    const pool = this.db.connectionPool();
    const rows = await pool.query<Identity[]>(
      'SELECT u.id user_id, p.id profile_id, u.password FROM users u JOIN ' + table(kind) +
      ' p ON p.user_id=u.id WHERE u.rol_id=0 AND u.status=1 AND p.status=1 ' +
      'AND (u.phone_number=? OR u.email=? OR p.mobile=?) LIMIT 2', [login, login, login]);
    const identity = rows[0];
    if (rows.length !== 1 || !identity || !/^\$2[aby]\$\d\d\$/.test(identity.password)) {
      await compare(password, dummyHash);
      throw denied();
    }
    let valid = false;
    try { valid = await compare(password, identity.password); } catch { /* unsupported hash */ }
    if (!valid) throw denied();
    const token = randomBytes(32).toString('base64url');
    await pool.query(
      'INSERT INTO mobile_lab_sessions (token_hash,user_id,profile_id,kind,expires_at) VALUES (?,?,?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))',
      [digest(token), identity.user_id, identity.profile_id, kind]);
    this.limiter.clear(key);
    return { token, user_id: String(identity.user_id), profile_id: identity.profile_id, kind, expires_in: 28800 };
  }

  async authenticate(kind: MobileKind, authorization?: string): Promise<SessionIdentity> {
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization ?? '');
    if (!match?.[1]) throw denied();
    const rows = await this.db.connectionPool().query<SessionIdentity[]>(
      'SELECT s.user_id,s.profile_id FROM mobile_lab_sessions s JOIN users u ON u.id=s.user_id ' +
      'JOIN ' + table(kind) + ' p ON p.id=s.profile_id AND p.user_id=u.id ' +
      'WHERE s.token_hash=? AND s.kind=? AND s.revoked_at IS NULL AND s.expires_at>UTC_TIMESTAMP() ' +
      'AND u.rol_id=0 AND u.status=1 AND p.status=1 LIMIT 1', [digest(match[1]), kind]);
    const identity = rows[0];
    if (!identity) throw denied();
    return identity;
  }

  async logout(kind: MobileKind, authorization?: string) {
    await this.authenticate(kind, authorization);
    const token = authorization!.slice(7);
    await this.db.connectionPool().query(
      'UPDATE mobile_lab_sessions SET revoked_at=UTC_TIMESTAMP() WHERE token_hash=? AND kind=?',
      [digest(token), kind]);
    return { revoked: true };
  }

  async changePassword(kind: MobileKind, authorization: string | undefined, current: unknown, next: unknown) {
    const identity = await this.authenticate(kind, authorization);
    if (typeof current !== 'string' || typeof next !== 'string' ||
        Buffer.byteLength(current) > 72 || Buffer.byteLength(next) > 72 || next.length < 8) {
      throw new BadRequestException('Contraseña inválida');
    }
    const connection = await this.db.connectionPool().getConnection();
    try {
      await connection.beginTransaction();
      const rows = await connection.query<{ password: string }[]>(
        'SELECT password FROM users WHERE id=? AND rol_id=0 AND status=1 FOR UPDATE', [identity.user_id]);
      const stored = rows[0]?.password;
      if (!stored || !/^\$2[aby]\$\d\d\$/.test(stored) || !(await compare(current, stored))) throw denied();
      const password = await hash(next, 12);
      await connection.query('UPDATE users SET password=?,updated_at=UTC_TIMESTAMP() WHERE id=?', [password, identity.user_id]);
      await connection.query('UPDATE mobile_lab_sessions SET revoked_at=UTC_TIMESTAMP() WHERE user_id=? AND revoked_at IS NULL', [identity.user_id]);
      await connection.commit();
      return { changed: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
  }
}
