import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { retryRolledBackOrderDeadlock } from '../orders/order-deadlock-retry.js';
import { MobileAuthService } from './mobile-auth.js';
import { MobileDatabase } from './mobile-database.js';

type Row = Record<string, unknown>;
@Injectable()
export class MobileRiderOrdersService {
  constructor(private readonly db: MobileDatabase, private readonly auth: MobileAuthService) {}

  async respond(authorization: string | undefined, orderId: string, action: unknown) {
    const identity = await this.auth.authenticate('rider', authorization);
    const id = Number(orderId), rider = Number(identity.profile_id);
    if (!/^\d+$/.test(orderId) || !Number.isSafeInteger(id) || id < 1 || (action !== 'accept' && action !== 'reject'))
      throw new BadRequestException('Acción inválida');
    return retryRolledBackOrderDeadlock(async () => {
      const c = await this.db.connectionPool().getConnection();
      const query = (sql: string, args: unknown[] = []) => c.execute(sql, args) as Promise<Row[]>;
      try {
        await c.beginTransaction();
        const [order] = await query('SELECT id,status,a_status,r_status FROM orders WHERE id=? AND rid=? FOR UPDATE', [id, rider]);
        if (!order) throw new NotFoundException('Pedido inexistente');
        const [profile] = await query('SELECT id FROM rider WHERE id=? AND status=1 FOR UPDATE', [rider]);
        if (!profile) throw new NotFoundException();
        if (['completed','cancelled','canceled'].includes(String(order.status).toLowerCase()))
          throw new ConflictException('Pedido cerrado');
        if (action === 'accept') {
          if (String(order.r_status) === 'Accepted' && String(order.status).toLowerCase() === 'processing') {
            await c.commit(); return { id, status: 'processing', replayed: true };
          }
          const [setting] = await query('SELECT rider_max_open_orders FROM setting LIMIT 1');
          const [exception] = await query('SELECT allowed_max FROM rider_order_cap_exceptions WHERE rider_id=? AND revoked_at IS NULL AND expires_at>NOW() ORDER BY id DESC LIMIT 1', [rider]);
          const [count] = await query("SELECT COUNT(*) n FROM orders WHERE rid=? AND LOWER(status) NOT IN ('completed','cancelled')", [rider]);
          if (Number(count?.n ?? 0) > Math.max(1, Number(setting?.rider_max_open_orders ?? 3), Number(exception?.allowed_max ?? 0)))
            throw new ConflictException('Límite de pedidos alcanzado');
          await c.execute("UPDATE orders SET status='processing',a_status=2,r_status='Accepted' WHERE id=?", [id]);
          await c.execute('UPDATE rider SET accept=accept+1 WHERE id=?', [rider]);
        } else {
          const [ledger] = await query("SELECT * FROM rider_ledger WHERE order_id=? AND type='delivery_rider_fee' AND status IN ('posted','pending') ORDER BY id DESC LIMIT 1 FOR UPDATE", [id]);
          if (ledger) {
            await c.execute("UPDATE rider_ledger SET status='reversed' WHERE id=?", [ledger.id]);
            const posted = ledger.status === 'posted' && Number(ledger.affects_balance) === 1;
            await c.execute('INSERT INTO rider_ledger (rider_id,order_id,recharge_id,split_id,reversal_of,type,direction,amount,affects_balance,status,payment_method,note,created_by_type,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NOW())',
              [ledger.rider_id,id,ledger.recharge_id,ledger.split_id,ledger.id,'reversal',ledger.direction === 'debit' ? 'credit' : 'debit',ledger.amount,posted ? 1 : 0,posted ? 'posted' : 'reversed',ledger.payment_method ?? '','Repartidor desasignado','rider',rider]);
          }
          await c.execute("UPDATE order_fee_splits SET rider_id=NULL WHERE order_id=? AND split_status='open'", [id]);
          await c.execute("UPDATE orders SET a_status=5,r_status='Rejected',rid=0 WHERE id=?", [id]);
          await c.execute('UPDATE rider SET reject=reject+1 WHERE id=?', [rider]);
        }
        await c.execute("INSERT INTO order_histories (order_id,event,actor_type,actor_id,actor_name,changes_json,note) VALUES (?,?,'rider',?,'Repartidor',?,'')",
          [id,action === 'accept' ? 'status' : 'unassigned',rider,JSON.stringify(action === 'accept'
            ? { status: { from: String(order.status), to: 'processing' } } : { rid: { from: String(rider), to: '0' } })]);
        await c.commit();
        return { id, status: action === 'accept' ? 'processing' : String(order.status), replayed: false };
      } catch (error) { await c.rollback(); throw error; } finally { c.release(); }
    });
  }
}
