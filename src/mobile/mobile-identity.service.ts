import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { createCipheriv, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { hash } from 'bcryptjs';
import type { PoolConnection } from 'mariadb';
import { MobileDatabase } from './mobile-database.js';
import { MobileKind, MobileLoginLimiter } from './mobile-auth.js';

type Registration = {
  name: string; email: string; mobile: string; ccode: string; imei: string;
  password: string; identification_document_id: number; identification_number: string;
};
type Challenge = { user_id: number | bigint | null; payload: string | null; code_digest: string;
  attempts: number; valid: number; consumed_at: Date | null };
const badCode = () => new UnauthorizedException('Código inválido o vencido');
const text = (value: unknown, max: number) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new BadRequestException('Datos inválidos');
  return value.trim();
};
const password = (value: unknown) => {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72) {
    throw new BadRequestException('Contraseña inválida');
  }
  return value;
};

@Injectable()
export class MobileIdentityService {
  private readonly limits = new MobileLoginLimiter(10);
  private readonly peers = new MobileLoginLimiter(60);
  constructor(private readonly db: MobileDatabase) {}

  async documents() {
    const rows = await this.db.connectionPool().query<{ id: bigint | number; code: string; name: string }[]>(
      'SELECT id,code,name FROM identification_documents WHERE is_enabled=1 ORDER BY id');
    return rows.map(row => ({ ...row, id: Number(row.id) }));
  }

  private limit(peer: string, identifier: string) {
    const key = createHmac('sha256', this.db.challengeKey()).update(identifier.toLowerCase()).digest('hex');
    this.peers.check(peer);
    this.limits.check(key);
  }
  private codeDigest(id: string, code: string) {
    return createHmac('sha256', this.db.challengeKey()).update(id + ':' + code).digest('hex');
  }
  private encrypt(code: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.db.challengeKey(), iv);
    const encrypted = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
  }
  private async issue(purpose: 'register' | 'reset', kind: MobileKind, userId: number | bigint | null, payload: string | null) {
    const id = randomBytes(32).toString('hex');
    const code = String(randomInt(100000, 1000000));
    const connection = await this.db.connectionPool().getConnection();
    try {
      await connection.beginTransaction();
      await connection.query('INSERT INTO mobile_lab_challenges (id,purpose,kind,user_id,payload,code_digest,expires_at) ' +
        'VALUES (?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE))',
      [id, purpose, kind, userId, payload, this.codeDigest(id, code)]);
      await connection.query('INSERT INTO mobile_lab_outbox (challenge_id,encrypted_code) VALUES (?,?)', [id, this.encrypt(code)]);
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
    return { challenge_id: id, expires_in: 600 };
  }

  async register(body: Record<string, unknown>, peer: string) {
    const email = text(body?.email, 254).toLowerCase();
    const mobile = text(body?.mobile, 32);
    this.limit(peer, 'register:' + mobile);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+?[0-9]{6,20}$/.test(mobile)) {
      throw new BadRequestException('Correo o móvil inválido');
    }
    const documentId = Number(body?.identification_document_id);
    if (!Number.isSafeInteger(documentId) || documentId <= 0) throw new BadRequestException('Documento inválido');
    const documentNumber = text(body?.identification_number, 64);
    const rows = await this.db.connectionPool().query<{ id: number }[]>(
      'SELECT id FROM identification_documents WHERE id=? AND is_enabled=1', [documentId]);
    if (!rows.length) throw new BadRequestException('Documento inválido');
    const data: Registration = {
      name: text(body?.name, 150), email, mobile, ccode: text(body?.ccode, 16),
      imei: text(body?.imei, 150), password: await hash(password(body?.password), 12),
      identification_document_id: documentId, identification_number: documentNumber,
    };
    return this.issue('register', 'client', null, JSON.stringify(data));
  }

  async requestReset(kind: MobileKind, value: unknown, peer: string) {
    const identifier = text(value, 254);
    this.limit(peer, 'reset:' + kind + ':' + identifier);
    const table = kind === 'client' ? 'client' : 'rider';
    const rows = await this.db.connectionPool().query<{ id: number | bigint }[]>(
      'SELECT u.id FROM users u JOIN ' + table + ' p ON p.user_id=u.id ' +
      'WHERE u.rol_id=0 AND u.status=1 AND p.status=1 AND (u.email=? OR u.phone_number=? OR p.mobile=?) LIMIT 2',
      [identifier, identifier, identifier]);
    return this.issue('reset', kind, rows.length === 1 ? rows[0]!.id : null, null);
  }

  private async consume<T>(kind: MobileKind, purpose: 'register' | 'reset', id: unknown, code: unknown,
    action: (connection: PoolConnection, challenge: Challenge, locks: string[]) => Promise<T>): Promise<T> {
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id) ||
        typeof code !== 'string' || !/^\d{6}$/.test(code)) throw badCode();
    const connection = await this.db.connectionPool().getConnection();
    const locks: string[] = [];
    try {
      await connection.beginTransaction();
      const rows = await connection.query<Challenge[]>(
        'SELECT user_id,payload,code_digest,attempts,consumed_at,(expires_at>UTC_TIMESTAMP()) valid ' +
        'FROM mobile_lab_challenges WHERE id=? AND kind=? AND purpose=? FOR UPDATE', [id, kind, purpose]);
      const challenge = rows[0];
      if (!challenge || !challenge.valid || challenge.consumed_at || challenge.attempts >= 5) {
        await connection.rollback(); throw badCode();
      }
      const expected = Buffer.from(challenge.code_digest, 'hex');
      const actual = Buffer.from(this.codeDigest(id, code), 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        await connection.query('UPDATE mobile_lab_challenges SET attempts=attempts+1 WHERE id=?', [id]);
        await connection.commit();
        throw badCode();
      }
      const result = await action(connection, challenge, locks);
      await connection.query('UPDATE mobile_lab_challenges SET consumed_at=UTC_TIMESTAMP(),payload=NULL WHERE id=?', [id]);
      await connection.commit();
      return result;
    } catch (error) { await connection.rollback(); throw error; }
    finally {
      try { for (const lock of locks) await connection.query('SELECT RELEASE_LOCK(?)', [lock]); }
      finally { connection.release(); }
    }
  }

  async verifyRegistration(id: unknown, code: unknown) {
    return this.consume('client', 'register', id, code, async (c, challenge, locks) => {
      if (!challenge.payload) throw badCode();
      const data = JSON.parse(challenge.payload) as Registration;
      const keys = ['mobile:' + data.mobile, 'email:' + data.email].map(value =>
        createHmac('sha256', this.db.challengeKey()).update('registration:' + value).digest('hex')).sort();
      for (const lock of keys) {
        const locked = await c.query<{ acquired: number }[]>('SELECT GET_LOCK(?,5) acquired', [lock]);
        if (Number(locked[0]?.acquired) !== 1) throw new ConflictException('Registro ocupado');
        locks.push(lock);
      }
        const existing = await c.query('SELECT id FROM users WHERE email=? OR phone_number=? LIMIT 1 FOR UPDATE', [data.email, data.mobile]);
        if (existing.length) throw new ConflictException('Cuenta existente');
        const doc = await c.query('SELECT id FROM identification_documents WHERE id=? AND is_enabled=1', [data.identification_document_id]);
        if (!doc.length) throw new BadRequestException('Documento inválido');
        const inserted = await c.query<{ insertId: number | bigint }>(
          'INSERT INTO users (name,email,phone_number,phone_code,password,rol_id,status,locale,terms_and_privacy_accepted,' +
          'marketing_emails_accepted,identification_document_id,identification_number) VALUES (?,?,?,?,?,0,1,?,0,0,?,?)',
          [data.name,data.email,data.mobile,data.ccode,data.password,'es',data.identification_document_id,data.identification_number]);
        await c.query('INSERT INTO client (user_id,name,imei,email,ccode,mobile,rdate,status,wallet,identification_document_id,identification_number) ' +
          'VALUES (?,?,?,?,?,?,UTC_TIMESTAMP(),1,0,?,?)',
        [inserted.insertId,data.name,data.imei,data.email,data.ccode,data.mobile,data.identification_document_id,data.identification_number]);
      return { created: true };
    });
  }

  async reset(kind: MobileKind, id: unknown, code: unknown, next: unknown) {
    const newPassword = password(next);
    return this.consume(kind, 'reset', id, code, async (c, challenge) => {
      if (!challenge.user_id) throw badCode();
      const rows = await c.query('SELECT id FROM users WHERE id=? AND rol_id=0 AND status=1 FOR UPDATE', [challenge.user_id]);
      if (!rows.length) throw badCode();
      const table = kind === 'client' ? 'client' : 'rider';
      const profiles = await c.query('SELECT id FROM ' + table + ' WHERE user_id=? AND status=1', [challenge.user_id]);
      if (!profiles.length) throw badCode();
      const newHash = await hash(newPassword, 12);
      await c.query('UPDATE users SET password=?,updated_at=UTC_TIMESTAMP() WHERE id=?', [newHash, challenge.user_id]);
      await c.query('UPDATE mobile_lab_sessions SET revoked_at=UTC_TIMESTAMP() WHERE user_id=? AND revoked_at IS NULL', [challenge.user_id]);
      return { changed: true };
    });
  }
}
