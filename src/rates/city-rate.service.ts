import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { CityRateRepository } from './city-rate.repository.js';

export type RateInput = {
  baseValue: string; additional: string | null; startDate: string; endDate: string;
  cityId: string; status: 'Activo' | 'Inactivo';
};
// Validate the exact decimal digits without converting monetary values to floats.
function decimal(value: unknown, integerDigits: number, scale: number): string {
  const invalid = () => new BadRequestException('Importe fuera de rango o precisión');
  if (typeof value !== 'string' || value.length > 80) throw invalid();
  const match = /^(\d*)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(value);
  if (!match || !(match[1] || match[2])) throw invalid();
  const whole = match[1] ?? '';
  const digits = whole + (match[2] ?? '');
  const first = digits.search(/[1-9]/);
  if (first === -1) return '0';
  const point = whole.length + Number(match[3] ?? 0);
  const last = digits.replace(/0+$/, '').length;
  if (point - first > integerDigits || last - point > scale) throw invalid();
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
  const startDate = date(b.startDate);
  const endDate = date(b.endDate);
  if (endDate < startDate) throw new BadRequestException('La vigencia finaliza antes del inicio');
  return { baseValue: decimal(b.baseValue, 8, 2),
    additional: b.additional == null || b.additional === '' ? '0' : decimal(b.additional, 14, 6),
    startDate, endDate, cityId: rateId(b.cityId), status: b.status };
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
