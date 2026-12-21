import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { PoolConnection } from 'mariadb';
import { createOrderTransaction, validOrderDateTime, type CreateOrderInput } from '../orders/order-create-transaction.js';
import { calculateOrderQuote } from '../orders/order-quote-data.js';
import { localDate } from '../orders/order-quote.js';
import { orderAddressLine, resolveOrderLine, type CatalogVariant } from '../orders/order-lines.js';
import { retryRolledBackOrderDeadlock } from '../orders/order-deadlock-retry.js';
import { MobileAuthService } from './mobile-auth.js';
import { MobileDatabase } from './mobile-database.js';

type Row = Record<string, unknown>;
type Line = { productId: number; variant: string; quantity: number };
const query = (c: PoolConnection, sql: string, args: unknown[] = []) => c.execute(sql, args) as Promise<Row[]>;
const money = (n: number) => Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;
function id(v: unknown) {
  if ((typeof v !== 'number' && typeof v !== 'string') || !/^\d+$/.test(String(v))) throw new BadRequestException('Identificador inválido');
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw new BadRequestException('Identificador inválido');
  return n;
}
function parse(body: Row, clientId: number): CreateOrderInput & { couponId: number } {
  if (!Array.isArray(body?.lines) || !body.lines.length || body.lines.length > 100 ||
      body.timing !== 'on_delivery' || typeof body.date !== 'string' || typeof body.time !== 'string' ||
      !validOrderDateTime(body.date, body.time)) throw new BadRequestException('Pedido inválido');
  const lines: Line[] = body.lines.map((v: unknown) => {
    const r = v as Row;
    if (!r || typeof r.variant !== 'string' || r.variant.length > 255 ||
        !Number.isSafeInteger(r.quantity) || Number(r.quantity) < 1 || Number(r.quantity) > 1000)
      throw new BadRequestException('Línea inválida');
    return { productId: id(r.productId), variant: r.variant, quantity: Number(r.quantity) };
  });
  return { clientId, addressId: id(body.address_id), paymentId: id(body.payment_id),
    areaId: body.area_id == null ? 0 : id(body.area_id), date: body.date, time: body.time,
    timing: 'on_delivery', tax: 0, delivery: 0, lines, couponId: body.coupon_id == null || body.coupon_id === 0 ? 0 : id(body.coupon_id) };
}

/** PHP selects the latest active product-level discount by start date and id. */
export function activeDiscount(rows: Row[], today: string) {
  const day = (v: unknown) => v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '').slice(0, 10);
  const valid = rows.filter(r => Number(r.status) !== 0 && r.variant_id == null &&
    day(r.starts_on) && day(r.starts_on) <= today && (!r.ends_on || day(r.ends_on) >= today));
  valid.sort((a, b) => day(b.starts_on).localeCompare(day(a.starts_on)) || Number(b.id) - Number(a.id));
  return valid.length ? Math.round(Number(valid[0]!.percent)) : 0;
}

async function price(c: PoolConnection, lines: { productId: number; amount: number }[], delivery: number, couponId: number, lock: boolean) {
  const suffix = lock ? ' FOR UPDATE' : '';
  const [setting] = await query(c, 'SELECT tax,timezone FROM setting LIMIT 1' + suffix);
  if (!setting) throw new BadRequestException('Configuración de precios no disponible');
  const today = localDate(String(setting.timezone || 'America/Bogota'));
  let subtotal = 0, discount = 0;
  for (const productId of [...new Set(lines.map(l => l.productId))].sort((a, b) => a - b)) {
    const rows = await query(c, 'SELECT id,variant_id,percent,starts_on,ends_on,status FROM product_discount WHERE product_id=? AND variant_id IS NULL' + suffix, [productId]);
    const percent = activeDiscount(rows, today);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) throw new ConflictException('Descuento pendiente de revisión');
    const amount = lines.filter(l => l.productId === productId).reduce((n, l) => n + l.amount, 0);
    subtotal += amount;
    discount += amount * percent / 100;
  }
  const tax = Number(setting.tax ?? 0);
  if (!Number.isFinite(tax) || tax < 0) throw new ConflictException('Impuesto pendiente de revisión');
  const taxAmount = (subtotal - discount) * tax / 100;
  const beforeCoupon = subtotal - discount + taxAmount + delivery;
  let couponAmount = 0;
  if (couponId) {
    const [coupon] = await query(c, 'SELECT c_value,min_amt,status FROM tbl_coupon WHERE id=?' + suffix, [couponId]);
    if (!coupon || Number(coupon.status) !== 1 || !(Number(coupon.min_amt) < Math.round(beforeCoupon)))
      throw new BadRequestException('Cupón no disponible');
    couponAmount = Number(coupon.c_value);
    if (!Number.isSafeInteger(couponAmount) || couponAmount < 0 || couponAmount > beforeCoupon)
      throw new BadRequestException('Cupón inválido');
  }
  return { total: money(beforeCoupon - couponAmount), tax, couponId, couponAmount,
    subtotal: money(subtotal), discount: money(discount), taxAmount: money(taxAmount), delivery: money(delivery) };
}

@Injectable()
export class MobileOrdersService {
  constructor(private readonly db: MobileDatabase, private readonly auth: MobileAuthService) {}

  async quote(authorization: string | undefined, body: Row) {
    const identity = await this.auth.authenticate('client', authorization);
    const input = parse(body, Number(identity.profile_id));
    const c = await this.db.connectionPool().getConnection();
    try {
      await c.beginTransaction();
      const [address] = await query(c, "SELECT * FROM address WHERE id=? AND uid=? AND (type IS NULL OR type<>'Aliado')", [input.addressId, input.clientId]);
      const [payment] = await query(c, 'SELECT id FROM payment_list WHERE id=? AND status=1', [input.paymentId]);
      if (!address || !payment || !Number(address.city_id) || !orderAddressLine(address)) throw new BadRequestException('Dirección o pago inválido');
      const [setting] = await query(c, 'SELECT order_city_ids FROM setting LIMIT 1');
      const cities = String(setting?.order_city_ids ?? '').split(',').map(Number).filter(Boolean);
      if (cities.length && !cities.includes(Number(address.city_id))) throw new BadRequestException('Ciudad no permitida');
      const { quote, areaValid, provenance } = await calculateOrderQuote((sql, args) => query(c, sql, args),
        { cityId: Number(address.city_id), productId: input.lines[0]!.productId, areaId: input.areaId ?? 0,
          address: orderAddressLine(address), latitude: address.latitude, longitude: address.longitude });
      if (!areaValid || quote.fee === null) throw new BadRequestException('Domicilio no disponible');
      const lines: { productId: number; amount: number }[] = [];
      for (const line of input.lines) {
        const [p] = await query(c, 'SELECT pprice,pgms FROM product WHERE id=? AND status=1', [line.productId]);
        if (!p) throw new BadRequestException('Producto inválido');
        const rows = await query(c, 'SELECT id,label,price,qty_on_hand FROM product_variant WHERE product_id=? AND status=1 ORDER BY sort_order,id', [line.productId]);
        const variants: CatalogVariant[] = rows.map(r => ({ id: Number(r.id), label: String(r.label), price: Number(r.price),
          qty_on_hand: r.qty_on_hand == null ? null : Number(r.qty_on_hand) }));
        if (!variants.length) {
          const labels = String(p.pgms ?? '').split('$;'), prices = String(p.pprice ?? '').split('$;');
          for (let i = 0; i < Math.max(labels.length, prices.length); i++) if (labels[i] || prices[i])
            variants.push({ id: 0, label: (labels[i] ?? '').trim(), price: Number(prices[i] ?? 0), qty_on_hand: null });
        }
        const resolved = resolveOrderLine(line, variants);
        if (!resolved || resolved.variantLabel !== line.variant.trim() || !Number.isFinite(resolved.amount) || resolved.amount < 0)
          throw new BadRequestException('Presentación inválida');
        lines.push({ productId: line.productId, amount: resolved.amount });
      }
      return { ...await price(c, lines, Number(quote.fee), input.couponId, false), delivery_source: quote.source, provenance };
    } finally { await c.rollback(); c.release(); }
  }

  async create(authorization: string | undefined, body: Row) {
    const identity = await this.auth.authenticate('client', authorization);
    const input = parse(body, Number(identity.profile_id));
    const key = body?.idempotency_key;
    if (typeof key !== 'string' || !/^[a-z0-9_-]{16,80}$/.test(key)) throw new BadRequestException('Clave de solicitud inválida');
    if (typeof body.expected_total !== 'number' || !Number.isFinite(body.expected_total) || body.expected_total < 0)
      throw new BadRequestException('Total esperado requerido');
    const expected = body.expected_total;
    const hash = createHash('sha256').update(JSON.stringify({ input, expected })).digest('hex');
    return retryRolledBackOrderDeadlock(async () => {
      const c = await this.db.connectionPool().getConnection();
      try {
        await c.beginTransaction();
        await c.execute('INSERT INTO mobile_lab_order_requests (client_id,request_key,request_hash) VALUES (?,?,?) ON DUPLICATE KEY UPDATE request_key=VALUES(request_key)', [input.clientId, key, hash]);
        const [request] = await query(c, 'SELECT request_hash,order_id FROM mobile_lab_order_requests WHERE client_id=? AND request_key=? FOR UPDATE', [input.clientId, key]);
        if (request?.request_hash !== hash) throw new ConflictException('La clave ya corresponde a otro pedido');
        if (request.order_id != null) {
          const [existing] = await query(c, 'SELECT id,oid,total FROM orders WHERE id=? AND uid=?', [request.order_id, input.clientId]);
          if (!existing) throw new ConflictException('Pedido pendiente de revisión');
          await c.commit();
          return { id: Number(existing.id), oid: String(existing.oid), total: Number(existing.total), replayed: true };
        }
        const result = await createOrderTransaction(c, input, { id: Number(identity.profile_id), name: 'Cliente', kind: 'client' },
          async (connection, lines, delivery) => {
            const calculated = await price(connection, lines, delivery, input.couponId, true);
            if (Math.abs(calculated.total - expected) > 0.001) throw new ConflictException('El total cambió; vuelva a cotizar');
            return calculated;
          });
        await c.execute('UPDATE mobile_lab_order_requests SET order_id=? WHERE client_id=? AND request_key=?', [result.id, input.clientId, key]);
        await c.commit();
        return { ...result, replayed: false };
      } catch (error) { await c.rollback(); throw error; } finally { c.release(); }
    });
  }
}
