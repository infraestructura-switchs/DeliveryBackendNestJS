import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { CityRateRepository } from './city-rate.repository.js';

export type RateInput = {
  baseValue: string; additional: string | null; startDate: string; endDate: string;
  cityId: string; status: 'Activo' | 'Inactivo';
};
function decimal(value: unknown): string {
  if (typeof value !== 'string' || value.length > 80 ||
    !/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))
    throw new BadRequestException('Importe inválido');
  return value;
}
function date(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1000-01-01')
    throw new BadRequestException('Fecha inválida');
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value)
    throw new BadRequestException('Fecha inválida');
  return value;
}
export function rateId(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n)
    throw new BadRequestException('Identificador inválido');
  return value;
}
export function validateRate(body: unknown): RateInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Formulario inválido');
  const b = body as Record<string, unknown>;
  const keys = ['baseValue', 'additional', 'startDate', 'endDate', 'cityId', 'status'];
  if (Object.keys(b).some(k => !keys.includes(k))) throw new BadRequestException('Campo desconocido');
  if (b.status !== 'Activo' && b.status !== 'Inactivo') throw new BadRequestException('Estado inválido');
  return { baseValue: decimal(b.baseValue),
    additional: b.additional == null || b.additional === '' ? '0' : decimal(b.additional),
    startDate: date(b.startDate), endDate: date(b.endDate), cityId: rateId(b.cityId), status: b.status };
}
@Injectable()
export class CityRateService {
  constructor(private readonly repository: CityRateRepository, private readonly writer: RateWriteDatabase) {}
  async list() {
    return (await this.repository.list()).map((r, i) => ({
      id: r.id, serial: i + 1, baseValue: r.base_value, additional: r.additional,
      startDate: r.start_date, endDate: r.end_date, cityId: r.city_id,
      city: r.city_name, status: r.status, published: r.status === 'Activo',
    }));
  }
  cities() { return this.repository.cities(); }
  private values(b: RateInput) { return [b.baseValue, b.additional, b.startDate, b.endDate, b.cityId, b.status]; }
  private async write(action: () => Promise<void>) {
    try { await action(); return { ok: true }; }
    catch (error) {
      if (error instanceof NotFoundException || error instanceof ServiceUnavailableException) throw error;
      const code = (error as { errno?: number }).errno;
      if (code === 1452 || code === 1264 || code === 1292 || code === 1366)
        throw new BadRequestException('Los datos no cumplen las restricciones de la tarifa');
      throw new ServiceUnavailableException('No se pudo guardar la tarifa');
    }
  }
  create(input: RateInput) {
    return this.write(() => this.writer.transaction(c => this.writer.create(c, this.values(input))));
  }
  update(id: string, input: RateInput) {
    return this.write(() => this.writer.transaction(async c => {
      if (!await this.writer.exists(c, id)) throw new NotFoundException('Tarifa no encontrada');
      await this.writer.update(c, this.values(input), id);
    }));
  }
  remove(id: string) {
    return this.write(() => this.writer.transaction(async c => {
      if (!await this.writer.exists(c, id)) throw new NotFoundException('Tarifa no encontrada');
      await this.writer.remove(c, id);
    }));
  }
}
