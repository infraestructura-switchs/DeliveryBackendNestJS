import { Injectable } from '@nestjs/common'
import { ReadDatabase } from '../database/read-database.js'
import { READ_QUERIES } from '../database/read-queries.js'
import type { AdminRow } from './auth.types.js'

@Injectable()
export class AdminRepository {
  constructor(private readonly db: ReadDatabase) {}
  findByUsername(username: string) { return this.db.select<AdminRow>(READ_QUERIES.adminByUsername, [username]) }
  findById(id: number) { return this.db.select<AdminRow>(READ_QUERIES.adminById, [id]) }
}
