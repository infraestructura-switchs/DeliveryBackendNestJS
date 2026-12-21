import { Injectable, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common'
import { createPool } from 'mariadb'
import type { Pool } from 'mariadb'
import { AppConfig } from '../config/app-config.js'
import { READ_QUERIES } from './read-queries.js'
import { REFERENCE_READ_QUERIES } from '../system-admin/reference-data.queries.js'
import { PQR_QUERIES } from '../pqr/pqr.queries.js'

const normalize = (sql: string) => sql.trim().replace(/\s+/g, ' ')
const allowedQueries = [...Object.values(READ_QUERIES), ...REFERENCE_READ_QUERIES, ...PQR_QUERIES].map(normalize)

@Injectable()
export class ReadDatabase implements OnApplicationShutdown {
  private readonly pool: Pool

  constructor(config: AppConfig) {
    this.pool = createPool({ ...config.settings.db, connectionLimit: 4, acquireTimeout: 3000,
      connectTimeout: 3000, socketTimeout: 5000, charset: 'utf8mb4',
      dateStrings: true, bigIntAsNumber: false, decimalAsNumber: false, multipleStatements: false,
      logger: { error: () => console.error(JSON.stringify({ event: 'database_error' })),
        warning: () => console.warn(JSON.stringify({ event: 'database_warning' })) } })
  }

  async select<T>(sql: string, values: readonly unknown[] = []): Promise<T[]> {
    if (!allowedQueries.includes(normalize(sql))) throw new Error('Consulta no autorizada')
    try {
      return await this.pool.query(sql, [...values]) as T[]
    } catch {
      // El error del driver puede contener SQL o parámetros.
      throw new ServiceUnavailableException('Base de datos no disponible')
    }
  }

  async onApplicationShutdown() { await this.pool.end() }
}
