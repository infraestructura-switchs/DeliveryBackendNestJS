import { Injectable } from '@nestjs/common';
import { ReadDatabase } from '../database/read-database.js';
import { READ_QUERIES } from '../database/read-queries.js';

export type CityRateRow = {
  id: string; base_value: string | null; additional: string | null;
  start_date: string; end_date: string; city_id: string | null;
  city_name: string | null; status: string | null;
};
export type CityOption = { id: string; city_name: string };
@Injectable()
export class CityRateRepository {
  constructor(private readonly db: ReadDatabase) {}
  list() { return this.db.select<CityRateRow>(READ_QUERIES.rates); }
  cities() { return this.db.select<CityOption>(READ_QUERIES.cities); }
}
