import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { MobileAuthService } from './mobile-auth.js';
import { MobileDatabase } from './mobile-database.js';

function integer(value: unknown, fallback: number, maximum: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new BadRequestException('Parámetro inválido');
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0 || n > maximum) throw new BadRequestException('Parámetro inválido');
  return n;
}

@Injectable()
export class MobileReadService {
  constructor(private readonly db: MobileDatabase, private readonly auth: MobileAuthService) {}

  async categories(authorization?: string) {
    await this.auth.authenticate('client', authorization);
    const pool = this.db.connectionPool();
    const categories = await pool.query('SELECT id,catname,catimg FROM category ORDER BY id');
    const subcategories = await pool.query('SELECT id,cat_id,name,img FROM subcategory ORDER BY id');
    return { categories, subcategories };
  }

  async products(authorization: string | undefined, query: Record<string, unknown>) {
    await this.auth.authenticate('client', authorization);
    const limit = integer(query.limit, 25, 50);
    if (!limit) throw new BadRequestException('Límite inválido');
    const offset = integer(query.offset, 0, 100000);
    const filters = ['status=1'];
    const values: (string | number)[] = [];
    for (const [key, column] of [['category_id', 'cid'], ['subcategory_id', 'sid'], ['ally_id', 'allyid']] as const) {
      if (query[key] !== undefined) {
        const id = integer(query[key], 0, 2147483647);
        if (!id) throw new BadRequestException('Identificador inválido');
        filters.push(column + '=?'); values.push(id);
      }
    }
    if (query.search !== undefined) {
      if (typeof query.search !== 'string' || query.search.length > 100) throw new BadRequestException('Búsqueda inválida');
      filters.push('pname LIKE ?'); values.push('%' + query.search + '%');
    }
    const pool = this.db.connectionPool();
    const rows = await pool.query<{ id: number }[]>(
      'SELECT id,pname,sname,cid,sid,psdesc,pgms,pprice,stock,pimg,discount,popular,allyid FROM product WHERE ' +
      filters.join(' AND ') + ' ORDER BY id LIMIT ? OFFSET ?', [...values, limit + 1, offset]);
    const hasMore = rows.length > limit;
    const products = rows.slice(0, limit);
    if (!products.length) return { items: [], limit, offset, has_more: false };
    const ids = products.map(p => p.id);
    const slots = ids.map(() => '?').join(',');
    const variants = await pool.query<{ product_id: number }[]>(
      'SELECT id,product_id,label,price,qty_on_hand,sort_order FROM product_variant WHERE status=1 AND product_id IN (' + slots + ') ORDER BY sort_order,id', ids);
    const images = await pool.query<{ product_id: number }[]>(
      'SELECT id,product_id,path,is_primary,sort_order FROM product_image WHERE product_id IN (' + slots + ') ORDER BY sort_order,id', ids);
    const discounts = await pool.query<{ product_id: number }[]>(
      'SELECT id,product_id,variant_id,percent,starts_on,ends_on,status FROM product_discount WHERE status=1 AND product_id IN (' + slots + ') ORDER BY id', ids);
    return { items: products.map(p => ({ ...p,
      variants: variants.filter(v => v.product_id === p.id),
      images: images.filter(v => v.product_id === p.id),
      discounts: discounts.filter(v => v.product_id === p.id),
    })), limit, offset, has_more: hasMore };
  }

  async areas(authorization: string | undefined, city: unknown) {
    await this.auth.authenticate('client', authorization);
    const cityId = integer(city, 0, Number.MAX_SAFE_INTEGER);
    if (!cityId) throw new BadRequestException('Ciudad requerida');
    return this.db.connectionPool().query(
      'SELECT id,name,dcharge,CAST(city_id AS CHAR) city_id FROM area_db WHERE status=1 AND city_id=? ORDER BY id', [cityId]);
  }

  async addresses(authorization?: string) {
    const identity = await this.auth.authenticate('client', authorization);
    return this.db.connectionPool().query(
      'SELECT id,CAST(city_id AS CHAR) city_id,hno,society,area,pincode,landmark,type,name,latitude,longitude ' +
      'FROM address WHERE uid=? AND status=1 ORDER BY id DESC', [identity.profile_id]);
  }

  async profile(kind: 'client' | 'rider', authorization?: string) {
    const identity = await this.auth.authenticate(kind, authorization);
    const table = kind === 'client' ? 'client' : 'rider';
    const rows = await this.db.connectionPool().query(
      'SELECT id,name,mobile,email,status FROM ' + table + ' WHERE id=? AND user_id=?',
      [identity.profile_id, identity.user_id]);
    return rows[0] ?? null;
  }

  async notifications(kind: 'client' | 'rider', authorization?: string) {
    const identity = await this.auth.authenticate(kind, authorization);
    const pool = this.db.connectionPool();
    if (kind === 'rider') {
      return pool.query('SELECT id,msg,date FROM rnoti WHERE rid=? ORDER BY id DESC LIMIT 100', [identity.profile_id]);
    }
    return pool.query(
      'SELECT n.id,n.title,n.msg,n.img,n.date,EXISTS(SELECT 1 FROM uread r WHERE r.uid=? AND r.nid=n.id) is_read ' +
      'FROM noti n ORDER BY n.id DESC LIMIT 100', [identity.profile_id]);
  }

  async markNotificationRead(authorization: string | undefined, id: unknown) {
    const identity = await this.auth.authenticate('client', authorization);
    const notificationId = integer(id, 0, 2147483647);
    if (!notificationId) throw new BadRequestException('Identificador inválido');
    const connection = await this.db.connectionPool().getConnection();
    try {
      await connection.beginTransaction();
      const rows = await connection.query<{ id: number }[]>('SELECT id FROM noti WHERE id=? FOR UPDATE', [notificationId]);
      if (!rows.length) throw new BadRequestException('Notificación inexistente');
      await connection.query(
        'INSERT INTO uread (uid,nid) SELECT ?,? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM uread WHERE uid=? AND nid=?)',
        [identity.profile_id, notificationId, identity.profile_id, notificationId]);
      await connection.commit();
      return { read: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
  }

  async orders(kind: 'client' | 'rider', authorization: string | undefined, query: Record<string, unknown>) {
    const identity = await this.auth.authenticate(kind, authorization);
    const limit = integer(query.limit, 25, 50);
    if (!limit) throw new BadRequestException('Límite inválido');
    const offset = integer(query.offset, 0, 100000);
    const owner = kind === 'client' ? 'uid' : 'rid';
    const rows = await this.db.connectionPool().query<{ id: number }[]>(
      'SELECT id,oid,order_date,status,total,p_method,payment_timing,payment_status FROM orders WHERE ' +
      owner + '=? ORDER BY id DESC LIMIT ? OFFSET ?', [identity.profile_id, limit + 1, offset]);
    return { items: rows.slice(0, limit), limit, offset, has_more: rows.length > limit };
  }

  async order(kind: 'client' | 'rider', authorization: string | undefined, id: unknown) {
    const identity = await this.auth.authenticate(kind, authorization);
    const orderId = integer(id, 0, 2147483647);
    if (!orderId) throw new BadRequestException('Identificador inválido');
    const owner = kind === 'client' ? 'uid' : 'rid';
    const pool = this.db.connectionPool();
    const rows = await pool.query<{ id: number }[]>(
      'SELECT id,oid,order_date,status,total,p_method,payment_timing,payment_status,address,latitude,longitude ' +
      'FROM orders WHERE id=? AND ' + owner + '=?', [orderId, identity.profile_id]);
    const order = rows[0];
    if (!order) throw new NotFoundException('Pedido inexistente');
    const lines = await pool.query(
      'SELECT product_id,product_name,variant_label,quantity,unit_price,amount FROM order_products ' +
      'WHERE order_id=? ORDER BY sort_order,id', [orderId]);
    return { ...order, lines };
  }

  async timeline(kind: 'client' | 'rider', authorization: string | undefined, id: unknown) {
    const identity=await this.auth.authenticate(kind,authorization), orderId=integer(id,0,2147483647);
    if (!orderId) throw new BadRequestException('Identificador inválido');
    const p=this.db.connectionPool(), owner=kind==='client'?'uid':'rid';
    const [order]=await p.query<{status:string;payment_status:string}[]>(
      'SELECT status,payment_status FROM orders WHERE id=? AND '+owner+'=?',[orderId,identity.profile_id]);
    if (!order) throw new NotFoundException('Pedido inexistente');
    const rows=await p.query<{event:string;actor_type:string;changes_json:string|null;created_at:Date}[]>(
      'SELECT event,actor_type,changes_json,created_at FROM order_histories WHERE order_id=? ORDER BY id',[orderId]);
    const events=rows.map(row=>{
      const changes:Record<string,unknown>={};
      try {
        const parsed=JSON.parse(row.changes_json??'{}') as Record<string,unknown>;
        for (const key of ['status','payment_status','rid','total']) {
          const v=parsed[key] as {from?:unknown;to?:unknown}|undefined;
          if (v && typeof v==='object' && ['string','number'].includes(typeof v.from) &&
              ['string','number'].includes(typeof v.to)) changes[key]={from:v.from,to:v.to};
        }
      } catch { /* Legacy history may contain non-JSON notes. */ }
      return {event:row.event,actor_type:row.actor_type,created_at:row.created_at,changes};
    });
    return {status:order.status,payment_status:order.payment_status,events};
  }
}
