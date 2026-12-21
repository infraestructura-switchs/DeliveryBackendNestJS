import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { MobileAuthService } from './mobile-auth.js';
import { MobileDatabase } from './mobile-database.js';

const clean = (v: unknown, max = 255): string => {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string' || v.length > max) throw new BadRequestException('Dirección inválida');
  return v.trim();
};
function number(v: unknown, fallback: number, max: number) {
  if (v === undefined || v === null || v === '') return fallback;
  if ((typeof v !== 'string' && typeof v !== 'number') || !Number.isFinite(Number(v)) || Math.abs(Number(v)) > max) {
    throw new BadRequestException('Coordenada o número inválido');
  }
  return Number(v);
}
function addressType(value: unknown) {
  const type = clean(value, 32);
  if (type === 'Aliado') return type;
  if (!type || ['casa', 'home', 'house'].includes(type.toLowerCase())) return 'Casa';
  if (['trabajo', 'work', 'office', 'oficina'].includes(type.toLowerCase())) return 'Trabajo';
  return 'Otro';
}

@Injectable()
export class MobileAddressService {
  constructor(private readonly db: MobileDatabase, private readonly auth: MobileAuthService) {}

  async save(authorization: string | undefined, body: Record<string, unknown>, id?: string) {
    const owner = await this.auth.authenticate('client', authorization);
    const city = number(body?.city_id, 0, Number.MAX_SAFE_INTEGER);
    if (!Number.isSafeInteger(city) || city <= 0) throw new BadRequestException('Ciudad inválida');
    const society = clean(body?.society) || clean(body?.address);
    let hno = clean(body?.hno);
    if (!hno && !society) throw new BadRequestException('Dirección requerida');
    if (!hno) hno = '-';
    const type = addressType(body?.type);
    const pin = number(body?.pincode, 0, 2147483647);
    if (!Number.isInteger(pin) || pin < 0) throw new BadRequestException('Código postal inválido');
    const lat = number(body?.latitude, 0, 90);
    const lng = number(body?.longitude, 0, 180);
    const addressId = id === undefined ? undefined : number(id, 0, 2147483647);
    if (addressId !== undefined && (!Number.isInteger(addressId) || addressId <= 0)) throw new BadRequestException('Identificador inválido');
    const c = await this.db.connectionPool().getConnection();
    try {
      await c.beginTransaction();
      const cities = await c.query<{ city_name: string }[]>('SELECT city_name FROM city WHERE city_id=?', [city]);
      if (!cities[0]) throw new BadRequestException('Ciudad inexistente');
      const values = [city, hno, society, clean(body?.area) || cities[0].city_name, pin,
        clean(body?.landmark), type, clean(body?.name) || type, lat, lng];
      let resultId: number | bigint;
      if (addressId !== undefined) {
        const existing = await c.query('SELECT id FROM address WHERE id=? AND uid=? FOR UPDATE', [addressId, owner.profile_id]);
        if (!existing.length) throw new NotFoundException('Dirección inexistente');
        await c.query('UPDATE address SET city_id=?,hno=?,society=?,area=?,pincode=?,landmark=?,type=?,name=?,latitude=?,longitude=? ' +
          'WHERE id=? AND uid=?', [...values, addressId, owner.profile_id]);
        resultId = addressId;
      } else {
        const inserted = await c.query<{ insertId: number | bigint }>(
          'INSERT INTO address (city_id,hno,society,area,pincode,landmark,type,name,latitude,longitude,uid,status) ' +
          'VALUES (?,?,?,?,?,?,?,?,?,?,?,1)', [...values, owner.profile_id]);
        resultId = inserted.insertId;
      }
      await c.commit();
      return { id: String(resultId) };
    } catch (error) { await c.rollback(); throw error; }
    finally { c.release(); }
  }

  async remove(authorization: string | undefined, id: string) {
    const owner = await this.auth.authenticate('client', authorization);
    const addressId = number(id, 0, 2147483647);
    if (!Number.isInteger(addressId) || addressId <= 0) throw new BadRequestException('Identificador inválido');
    const result = await this.db.connectionPool().query<{ affectedRows: number }>(
      'DELETE FROM address WHERE id=? AND uid=?', [addressId, owner.profile_id]);
    if (!result.affectedRows) throw new NotFoundException('Dirección inexistente');
    return { deleted: true };
  }
}
