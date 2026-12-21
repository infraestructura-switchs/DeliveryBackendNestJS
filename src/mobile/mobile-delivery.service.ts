import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolConnection } from 'mariadb';
import { validateImage } from '../catalog/image-validation.js';
import { cashMethod, recordMobileCollection, settlement } from '../finance/mobile-cash.js';
import { completeLedger, restoreStock, reverseLedger } from '../orders/order-lifecycle.js';
import { retryRolledBackOrderDeadlock } from '../orders/order-deadlock-retry.js';
import { MobileAuthService } from './mobile-auth.js';
import { MobileDatabase } from './mobile-database.js';

type Row = Record<string, unknown>;
const query = (c: PoolConnection, sql: string, args: unknown[] = []) => c.execute(sql, args) as Promise<Row[]>;
export function signature(value: unknown) {
  if (typeof value !== 'string') throw new BadRequestException('Firma requerida');
  const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[1]!.length > 350000) throw new BadRequestException('Firma inválida');
  const bytes = Buffer.from(match[1]!, 'base64');
  if (bytes.toString('base64') !== match[1]) throw new BadRequestException('Firma inválida');
  validateImage({ originalname: 'signature.png', size: bytes.length, buffer: bytes }, 256 * 1024);
  return value;
}
function positive(value: unknown) {
  if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value)) || Number(value) < 1) throw new BadRequestException('Identificador inválido');
  return Number(value);
}
@Injectable()
export class MobileDeliveryService {
  constructor(private readonly db: MobileDatabase, private readonly auth: MobileAuthService) {}
  async cancel(authorization: string | undefined, orderId: string, comment: unknown) {
    const rider=Number((await this.auth.authenticate('rider',authorization)).profile_id), id=positive(orderId);
    if (typeof comment!=='string' || !comment.trim() || comment.length>1000) throw new BadRequestException('Motivo inválido');
    return retryRolledBackOrderDeadlock(async()=>{
      const c=await this.db.connectionPool().getConnection();
      try {
        await c.beginTransaction();
        const [o]=await query(c,'SELECT status,payment_status,s_photo FROM orders WHERE id=? AND rid=? FOR UPDATE',[id,rider]);
        if (!o) throw new NotFoundException('Pedido inexistente');
        if (o.status==='cancelled' && o.s_photo===comment) { await c.commit(); return {id,status:'cancelled',replayed:true}; }
        if (!['processing','asignado'].includes(String(o.status).toLowerCase()) || o.payment_status==='paid')
          throw new ConflictException('Pedido no cancelable');
        await c.execute("UPDATE orders SET a_status=4,r_status='Cancelled',status='cancelled',s_photo=? WHERE id=?",[comment,id]);
        await restoreStock(c,id);
        await reverseLedger(c,id,rider,'rider');
        await c.execute("INSERT INTO order_histories (order_id,event,actor_type,actor_id,actor_name,changes_json,note) VALUES (?,'cancelled','rider',?,'Repartidor',?,?)",
          [id,rider,JSON.stringify({status:{from:String(o.status),to:'cancelled'}}),comment.slice(0,191)]);
        await c.commit(); return {id,status:'cancelled',replayed:false};
      } catch(error) { await c.rollback(); throw error; } finally { c.release(); }
    });
  }
  async complete(authorization: string | undefined, orderId: string, body: Row) {
    const identity = await this.auth.authenticate('rider', authorization);
    const rider = Number(identity.profile_id), id = positive(orderId), photo = signature(body?.signature);
    return retryRolledBackOrderDeadlock(async () => {
      const c = await this.db.connectionPool().getConnection();
      try {
        await c.beginTransaction();
        const [order] = await query(c, 'SELECT * FROM orders WHERE id=? AND rid=? FOR UPDATE', [id,rider]);
        if (!order) throw new NotFoundException('Pedido inexistente');
        const [profile] = await query(c, 'SELECT id FROM rider WHERE id=? AND status=1 FOR UPDATE', [rider]);
        if (!profile) throw new NotFoundException();
        const paid = String(order.payment_status) === 'paid';
        if (String(order.status).toLowerCase() === 'completed') {
          const samePayment=order.payment_timing==='on_delivery'
            ? String(order.collected_p_method)===String(body.payment_method_id) && Number(order.collected_amount)===Number(body.received_amount)
            : body.payment_method_id==null && body.received_amount==null;
          if (!paid || order.photo !== photo || !samePayment)
            throw new ConflictException('Entrega ya registrada con otros datos');
          await c.commit(); return { id, status: 'completed', replayed: true };
        }
        if (String(order.status).toLowerCase() !== 'processing' || order.r_status !== 'Accepted')
          throw new ConflictException('Pedido no habilitado para entrega');
        const [split] = await query(c, 'SELECT split_status,rider_id FROM order_fee_splits WHERE order_id=? FOR UPDATE', [id]);
        if (!split || split.split_status !== 'open' || Number(split.rider_id) !== rider)
          throw new ConflictException('Comisión pendiente de revisión');
        if (!paid) {
          if (order.payment_timing !== 'on_delivery') throw new ConflictException('Pago pendiente de revisión');
          const method = positive(body.payment_method_id);
          const [payment] = await query(c, 'SELECT id,title FROM payment_list WHERE id=? AND status=1', [method]);
          if (!payment) throw new BadRequestException('Método de pago inválido');
          const label = String(payment.title ?? '');
          const amounts = settlement(order.total, body.received_amount, cashMethod(label + ' ' + method));
          await c.execute("UPDATE orders SET payment_status='paid',paid_at=NOW(),collected_p_method=?,collected_amount=?,change_amount=? WHERE id=?",
            [String(method),amounts.received,amounts.change,id]);
          await recordMobileCollection(c,rider,id,label,String(method),amounts);
          await c.execute("INSERT INTO order_histories (order_id,event,actor_type,actor_id,actor_name,changes_json,note) VALUES (?,'payment','rider',?,'Repartidor',?,'')",
            [id,rider,JSON.stringify({ payment_status: { from: String(order.payment_status), to: 'paid' } })]);
          await completeLedger(c,id,{ ...order, collected_p_method: String(method), collected_amount: amounts.received, change_amount: amounts.change },rider,'rider');
        } else {
          if (body.payment_method_id != null || body.received_amount != null) throw new BadRequestException('Pedido ya pagado');
          await completeLedger(c,id,order,rider,'rider');
        }
        await c.execute("UPDATE orders SET a_status=3,r_status='Delivered',status='completed',photo=? WHERE id=?", [photo,id]);
        await c.execute('UPDATE rider SET complete=complete+1 WHERE id=?', [rider]);
        await c.execute("INSERT INTO order_histories (order_id,event,actor_type,actor_id,actor_name,changes_json,note) VALUES (?,'completed','rider',?,'Repartidor',?,'')",
          [id,rider,JSON.stringify({ status: { from: String(order.status), to: 'completed' } })]);
        await c.commit(); return { id, status: 'completed', replayed: false };
      } catch (error) { await c.rollback(); throw error; } finally { c.release(); }
    });
  }
}
