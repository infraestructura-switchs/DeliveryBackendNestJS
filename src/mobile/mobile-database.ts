import { Injectable, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import { createPool, Pool } from 'mariadb';
import { readFileSync } from 'node:fs';
import { hkdfSync } from 'node:crypto';

/** Separate, opt-in pool. Never falls back to the administrative credentials. */
@Injectable()
export class MobileDatabase implements OnApplicationShutdown {
  private pool?: Pool;

  connectionPool(): Pool {
    if (process.env.DELIVERY_MOBILE_LAB !== 'enabled' ||
        process.env.MOBILE_DB_HOST !== 'delivery-manual-db' ||
        process.env.MOBILE_DB_NAME !== 'delivery_manual' ||
        !process.env.MOBILE_DB_USER || !process.env.MOBILE_DB_PASSWORD_FILE) {
      throw new ServiceUnavailableException('Laboratorio móvil no habilitado');
    }
    if (!this.pool) {
      const password = readFileSync(process.env.MOBILE_DB_PASSWORD_FILE, 'utf8').trim();
      if (!password) throw new ServiceUnavailableException('Laboratorio móvil no configurado');
      this.pool = createPool({
        host: 'delivery-manual-db', port: 3306, database: 'delivery_manual',
        user: process.env.MOBILE_DB_USER, password, connectionLimit: 4,
        acquireTimeout: 5000, multipleStatements: false,
      });
    }
    return this.pool;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool?.end();
  }

  challengeKey(): Buffer {
    this.connectionPool();
    const password = readFileSync(process.env.MOBILE_DB_PASSWORD_FILE!, 'utf8').trim();
    return Buffer.from(hkdfSync('sha256', password, '', 'chasqui-mobile-lab-challenges-v1', 32));
  }
}
