import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { createPool, Pool, PoolConnection } from 'mariadb';
import { AppConfig } from '../config/app-config.js';

const SQL = {
  lock: 'SELECT rate_city_id FROM rate_city WHERE rate_city_id = ? FOR UPDATE',
  create: 'INSERT INTO rate_city (base_value, additional, start_date, end_date, city_id, status) VALUES (?, ?, ?, ?, ?, ?)',
  update: 'UPDATE rate_city SET base_value = ?, additional = ?, start_date = ?, end_date = ?, city_id = ?, status = ? WHERE rate_city_id = ?',
  remove: 'DELETE FROM rate_city WHERE rate_city_id = ?',
} as const;

export class TransactionOutcomeUnknown extends ServiceUnavailableException {
  constructor(){super('Resultado de transacción pendiente de comprobar');}
}

@Injectable()
export class RateWriteDatabase {
  private readonly pool?: Pool;
  constructor(config: AppConfig) {
    const user = process.env.DB_WRITE_USER;
    const file = process.env.DB_WRITE_PASSWORD_FILE;
    if (user && file) {
      const password = readFileSync(file, 'utf8').trim();
      if (!password) throw new Error('Credencial de escritura vacÃ­a');
      const db = config.settings.db;
      this.pool = createPool({ host: db.host, port: db.port, database: db.database,
        user, password, connectionLimit: 3, multipleStatements: false });
    }
  }
  async transaction<T>(operation: (connection: PoolConnection) => Promise<T>): Promise<T> {
    if (!this.pool) throw new ServiceUnavailableException('Escritura local no configurada');
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      let result:T;
      try { result=await operation(connection); }
      catch(error){
        try {await connection.rollback();}catch{throw new TransactionOutcomeUnknown();}
        throw error;
      }
      try {await connection.commit();}catch{throw new TransactionOutcomeUnknown();}
      return result;
    } finally { connection.release(); }
  }
  async exists(c: PoolConnection, id: string) {
    const rows = await c.execute(SQL.lock, [id]) as unknown[];
    return rows.length > 0;
  }
  async create(c: PoolConnection, values: unknown[]) {
    await c.execute(SQL.create, values);
  }
  async update(c: PoolConnection, values: unknown[], id: string) {
    await c.execute(SQL.update, [...values, id]);
  }
  async remove(c: PoolConnection, id: string) {
    await c.execute(SQL.remove, [id]);
  }
  async onApplicationShutdown() { await this.pool?.end(); }
}
