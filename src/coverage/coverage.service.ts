import { BadRequestException, Injectable, NotFoundException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import type { PoolConnection } from 'mariadb';
import { ReadDatabase } from '../database/read-database.js';
import { READ_QUERIES } from '../database/read-queries.js';
import { COVERAGE_QUERIES } from '../database/f07-queries.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { rateId, validateRate } from '../rates/city-rate.service.js';

export type CoverageKind = 'areas' | 'neighborhoods' | 'destinations';
export function coverageKind(value: string): CoverageKind {
  if (value !== 'areas' && value !== 'neighborhoods' && value !== 'destinations')
    throw new NotFoundException();
  return value;
}

const statements = {
  areas: {
    lock: 'SELECT id FROM area_db WHERE id=? FOR UPDATE',
    create: 'INSERT INTO area_db (name,dcharge,city_id,status) VALUES (?,?,?,?)',
    update: 'UPDATE area_db SET name=?,dcharge=?,city_id=?,status=? WHERE id=?',
    remove: 'DELETE FROM area_db WHERE id=?',
  },
  neighborhoods: {
    lock: 'SELECT rate_neighborhood_id FROM rate_neighborhood WHERE rate_neighborhood_id=? FOR UPDATE',
    create: 'INSERT INTO rate_neighborhood (base_value,additional,start_date,end_date,neighborhood_id,status) VALUES (?,?,?,?,?,?)',
    update: 'UPDATE rate_neighborhood SET base_value=?,additional=?,start_date=?,end_date=?,neighborhood_id=?,status=? WHERE rate_neighborhood_id=?',
    remove: 'DELETE FROM rate_neighborhood WHERE rate_neighborhood_id=?',
  },
  destinations: {
    lock: 'SELECT rate_destination_id FROM rate_destination WHERE rate_destination_id=? FOR UPDATE',
    create: 'INSERT INTO rate_destination (base_value,additional,start_date,end_date,destination_id,status) VALUES (?,?,?,?,?,?)',
    update: 'UPDATE rate_destination SET base_value=?,additional=?,start_date=?,end_date=?,destination_id=?,status=? WHERE rate_destination_id=?',
    remove: 'DELETE FROM rate_destination WHERE rate_destination_id=?',
  },
} as const;

function values(kind: CoverageKind, body: unknown): unknown[] {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Datos inválidos');
  const b = body as Record<string, unknown>;
  const allowed = kind === 'areas' ? ['name','dcharge','cityId','status'] : ['baseValue','additional','startDate','endDate','targetId','status'];
  if (Object.keys(b).some(key => !allowed.includes(key))) throw new BadRequestException('Datos inválidos');
  if (kind === 'areas') {
    if (typeof b.name !== 'string' || !b.name.trim() || typeof b.dcharge !== 'string' ||
        !/^-?\d+(\.\d+)?$/.test(b.dcharge) || !Number.isFinite(Number(b.dcharge)) ||
        (b.status !== '1' && b.status !== '0')) throw new BadRequestException('Datos inválidos');
    return [b.name, b.dcharge, rateId(b.cityId), b.status];
  }
  const r = validateRate({ baseValue:b.baseValue, additional:b.additional, startDate:b.startDate, endDate:b.endDate, cityId:b.targetId, status:b.status });
  return [r.baseValue, r.additional, r.startDate, r.endDate, r.cityId, r.status];
}

@Injectable()
export class CoverageService {
  constructor(private readonly db: ReadDatabase, private readonly writer: RateWriteDatabase) {}
  async list(kind: CoverageKind) {
    if (kind === 'areas') {
      const rows = await this.db.select<{id:string;name:string;dcharge:number;city_id:string|null;city_name:string|null;status:string}>(COVERAGE_QUERIES.areas);
      return rows.map((r,i) => ({ id:r.id, serial:i+1, name:r.name, dcharge:String(r.dcharge), cityId:r.city_id, cityName:r.city_name, status:r.status }));
    }
    const rows = await this.db.select<{id:string;base_value:string;additional:string|null;start_date:string;end_date:string;target_id:string|null;target_name:string|null;status:string|null}>(COVERAGE_QUERIES[kind]);
    return rows.map((r,i) => ({ id:r.id, serial:i+1, baseValue:r.base_value, additional:r.additional, startDate:r.start_date, endDate:r.end_date, targetId:r.target_id, targetName:r.target_name, status:r.status }));
  }
  async options(kind: CoverageKind) {
    if (kind === 'areas') {
      const rows = await this.db.select<{id:string;city_name:string}>(READ_QUERIES.cities);
      return rows.map(r => ({id:r.id,name:r.city_name}));
    }
    return this.db.select<{id:string;name:string}>(kind === 'neighborhoods' ? COVERAGE_QUERIES.neighborhoodOptions : COVERAGE_QUERIES.destinationOptions);
  }
  private async write(action: () => Promise<void>) {
    try { await action(); return {ok:true}; }
    catch (e) {
      if (e instanceof NotFoundException) throw e;
      const errno = (e as {errno?:number}).errno;
      if (errno === 1451) throw new ConflictException('El registro tiene dependencias');
      if (errno === 1452 || errno === 1264 || errno === 1292 || errno === 1366) throw new BadRequestException('Datos inválidos');
      throw new ServiceUnavailableException('No fue posible completar la operación');
    }
  }
  private async lock(c: PoolConnection, kind: CoverageKind, id: string) {
    const rows = await c.execute(statements[kind].lock, [id]) as unknown[];
    if (!rows.length) throw new NotFoundException('Registro no encontrado');
  }
  create(kind: CoverageKind, body: unknown) {
    const v = values(kind, body);
    return this.write(() => this.writer.transaction(async c => { await c.execute(statements[kind].create, v); }));
  }
  update(kind: CoverageKind, id: string, body: unknown) {
    const v = values(kind, body);
    return this.write(() => this.writer.transaction(async c => {
      await this.lock(c, kind, id); await c.execute(statements[kind].update, [...v,id]);
    }));
  }
  remove(kind: CoverageKind, id: string) {
    return this.write(() => this.writer.transaction(async c => {
      await this.lock(c, kind, id); await c.execute(statements[kind].remove, [id]);
    }));
  }
}
