import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { PoolConnection } from 'mariadb';
import { ledgerCents } from '../finance/recharge-ledger.js';
import { cashChart, openMobileCash, refreshMobileCash } from '../finance/mobile-cash.js';
import { commissionDateRange } from '../finance/commission-report.js';
import { retryRolledBackOrderDeadlock } from '../orders/order-deadlock-retry.js';
import { MobileAuthService, type MobileKind } from './mobile-auth.js';
import { MobileDatabase } from './mobile-database.js';

type Row = Record<string, unknown>;
const query = (c: PoolConnection, sql: string, args: unknown[] = []) => c.execute(sql,args) as Promise<Row[]>;
function amount(value: unknown) {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^\d{1,12}(?:\.\d{1,2})?$/.test(String(value)))
    throw new BadRequestException('Importe inválido');
  const cents = ledgerCents(value);
  return (cents / 100n).toString() + '.' + (cents % 100n).toString().padStart(2,'0');
}
function decimal(cents: bigint) {
  const sign = cents < 0n ? '-' : '', n = cents < 0n ? -cents : cents;
  return sign + (n/100n).toString() + '.' + (n%100n).toString().padStart(2,'0');
}
function id(value: unknown) {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value)) || Number(value)<1) throw new BadRequestException('Identificador inválido');
  return Number(value);
}
@Injectable()
export class MobileFinanceService {
  constructor(private readonly db: MobileDatabase, private readonly auth: MobileAuthService) {}
  private async write<T>(authorization: string | undefined, fn: (c: PoolConnection, rider: number) => Promise<T>) {
    const identity = await this.auth.authenticate('rider',authorization), rider = Number(identity.profile_id);
    return retryRolledBackOrderDeadlock(async () => {
      const c = await this.db.connectionPool().getConnection();
      try {
        await c.beginTransaction();
        if (!(await query(c,'SELECT id FROM rider WHERE id=? AND status=1 FOR UPDATE',[rider])).length) throw new NotFoundException();
        const result = await fn(c,rider);
        await c.commit(); return result;
      } catch (error) { await c.rollback(); throw error; } finally { c.release(); }
    });
  }
  async cash(authorization: string | undefined) {
    const rider = Number((await this.auth.authenticate('rider',authorization)).profile_id);
    const p = this.db.connectionPool();
    const sessions = await p.query<Row[]>("SELECT id,rider_id,status,opened_at,closed_at,opening_float,expected_cash,counted_cash,discrepancy,closing_note FROM cash_register_sessions WHERE rider_id=? AND status IN ('open','pending_approval') ORDER BY id DESC",[rider]);
    const session = sessions.find(s=>s.status==='open') ?? sessions[0] ?? null;
    const movements = session ? await p.query<Row[]>('SELECT id,order_id,happened_at,type,reference,reason,amount,running_amount,handover_status FROM cash_register_transactions WHERE cash_register_session_id=? AND rider_id=? ORDER BY happened_at,id',[session.id,rider]) : [];
    const denominations = await p.query<Row[]>('SELECT id,value FROM cash_denominations WHERE is_active=1 ORDER BY sort_order,id');
    return { session, movements, denominations, can_activate: !sessions.some(s=>s.status==='pending_approval') };
  }
  async open(authorization: string | undefined, value: unknown) {
    const opening = amount(value ?? 0);
    return this.write(authorization, async(c,rider)=>({ id: String((await openMobileCash(c,rider,opening)).id), status:'open' }));
  }
  async close(authorization: string | undefined, body: Row) {
    const counted = amount(body?.counted_cash), note = body?.note ?? '';
    if (typeof note !== 'string' || note.length > 191) throw new BadRequestException('Nota inválida');
    const counts = body?.counts ?? [];
    if (!Array.isArray(counts) || counts.length > 100) throw new BadRequestException('Conteo inválido');
    return this.write(authorization, async(c,rider)=>{
      const [s] = await query(c,"SELECT id FROM cash_register_sessions WHERE rider_id=? AND status='open' ORDER BY id DESC LIMIT 1 FOR UPDATE",[rider]);
      if (!s) throw new ConflictException('No hay caja abierta');
      const expected = await refreshMobileCash(c,s.id);
      const diff = decimal(ledgerCents(counted)-ledgerCents(expected));
      const seen = new Set<number>();
      for (const item of counts as Row[]) {
        const denomination = id(item?.id ?? item?.cash_denomination_id ?? item?.denomination_id);
        const n = Number(item?.count);
        if (seen.has(denomination) || !Number.isSafeInteger(n) || n<0 || n>100000) throw new BadRequestException('Conteo inválido');
        seen.add(denomination);
        const [d] = await query(c,'SELECT value FROM cash_denominations WHERE id=? AND is_active=1',[denomination]);
        if (!d) throw new BadRequestException('Denominación inválida');
        await c.execute('INSERT INTO cash_register_counts (cash_register_session_id,cash_denomination_id,count,subtotal,created_at,updated_at) VALUES (?,?,?,?,NOW(),NOW())',
          [s.id,denomination,n,decimal(ledgerCents(d.value)*BigInt(n))]);
      }
      await c.execute("UPDATE cash_register_sessions SET closed_by=?,closed_at=NOW(),expected_cash=?,counted_cash=?,discrepancy=?,status='pending_approval',closing_note=?,updated_at=NOW() WHERE id=?",
        [rider,expected,counted,diff,note,s.id]);
      await c.execute('UPDATE rider SET a_status=0 WHERE id=?',[rider]);
      return { id:String(s.id), status:'pending_approval', expected_cash:expected, counted_cash:counted, discrepancy:diff };
    });
  }
  async handover(authorization: string | undefined, transactionId: string, status: unknown) {
    const txn = id(transactionId);
    if (status !== 'held' && status !== 'delivered') throw new BadRequestException('Entrega inválida');
    return this.write(authorization,async(c,rider)=>{
      const [row] = await query(c,"SELECT id FROM cash_register_transactions WHERE id=? AND rider_id=? AND type='cash_sale' FOR UPDATE",[txn,rider]);
      if (!row) throw new NotFoundException('Movimiento inexistente');
      await c.execute('UPDATE cash_register_transactions SET handover_status=?,handed_over_at='+
        (status==='delivered'?'NOW()':'NULL')+',handed_over_by=?,updated_at=NOW() WHERE id=?',
        [status,status==='delivered'?rider:null,txn]);
      return { id:txn,status };
    });
  }
  async recharge(authorization: string | undefined, body: Row) {
    const value = amount(body?.amount), key = body?.idempotency_key;
    if (ledgerCents(value)<=0n || typeof key!=='string' || !/^[a-z0-9_-]{16,80}$/.test(key)) throw new BadRequestException('Recarga inválida');
    const hash = createHash('sha256').update(value).digest('hex');
    return this.write(authorization,async(c,rider)=>{
      await c.execute('INSERT INTO mobile_lab_financial_requests (rider_id,request_key,request_hash) VALUES (?,?,?) ON DUPLICATE KEY UPDATE request_key=VALUES(request_key)',[rider,key,hash]);
      const [req] = await query(c,'SELECT request_hash,recharge_id FROM mobile_lab_financial_requests WHERE rider_id=? AND request_key=? FOR UPDATE',[rider,key]);
      if (req?.request_hash!==hash) throw new ConflictException('Clave reutilizada');
      if (req.recharge_id!=null) return { id:String(req.recharge_id),replayed:true };
      const result = await c.execute("INSERT INTO recharge_deliveryboy (rider_id,amount,img,status) VALUES (?,?,'','Activo')",[rider,value]) as { insertId:bigint };
      await c.execute('UPDATE mobile_lab_financial_requests SET recharge_id=? WHERE rider_id=? AND request_key=?',[result.insertId,rider,key]);
      return { id:String(result.insertId),replayed:false };
    });
  }
  async ledger(authorization: string | undefined, limitValue?: unknown, offsetValue?: unknown) {
    const limit=limitValue===undefined?20:id(limitValue);
    const offset=offsetValue===undefined||offsetValue==='0'?0:id(offsetValue);
    if (limit>50 || offset>100000) throw new BadRequestException('Paginación inválida');
    const rider=Number((await this.auth.authenticate('rider',authorization)).profile_id), p=this.db.connectionPool();
    const [balance] = await p.query<Row[]>("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount WHEN direction='debit' THEN -amount ELSE 0 END),0) balance FROM rider_ledger WHERE rider_id=? AND affects_balance=1 AND status='posted'",[rider]);
    const entries=await p.query<Row[]>('SELECT id,order_id,recharge_id,type,direction,amount,affects_balance,status,payment_method,note,created_at FROM rider_ledger WHERE rider_id=? ORDER BY id DESC LIMIT ? OFFSET ?',[rider,limit+1,offset]);
    const recharges=await p.query<Row[]>('SELECT recharge_deliveryboy_id id,amount,total,status,reload_date,created_at FROM recharge_deliveryboy WHERE rider_id=? ORDER BY recharge_deliveryboy_id DESC LIMIT ? OFFSET ?',[rider,limit+1,offset]);
    return { balance:balance?.balance??'0.00',entries:entries.slice(0,limit),recharges:recharges.slice(0,limit),
      limit,offset,entries_has_more:entries.length>limit,recharges_has_more:recharges.length>limit };
  }
  async earnings(authorization: string | undefined) {
    const rider=Number((await this.auth.authenticate('rider',authorization)).profile_id), p=this.db.connectionPool();
    const [session]=await p.query<Row[]>("SELECT * FROM cash_register_sessions WHERE rider_id=? AND status IN ('open','pending_approval') ORDER BY FIELD(status,'open','pending_approval'),id DESC LIMIT 1",[rider]);
    const [bounds]=await p.query<Row[]>('SELECT COALESCE(?,CURDATE()) start_at,COALESCE(?,NOW()) end_at',[session?.opened_at??null,session?.closed_at??null]);
    const args=[rider,bounds?.start_at,bounds?.end_at];
    const filter="FROM order_fee_splits s JOIN orders o ON o.id=s.order_id WHERE s.rider_id=? AND LOWER(o.status)='completed' AND s.reversed_at IS NULL AND COALESCE(o.updated_at,o.order_date,s.created_at) BETWEEN ? AND ?";
    const [total]=await p.query<Row[]>('SELECT COALESCE(SUM(s.rider_amount),0) earned,COUNT(*) orders_count '+filter,args);
    const orders=await p.query<Row[]>('SELECT o.id order_id,o.total,s.delivery_fee,s.rider_amount,s.rider_pct,o.collected_amount,o.collected_p_method,o.payment_status,COALESCE(o.updated_at,o.order_date,s.created_at) completed_at '+filter+' ORDER BY completed_at DESC,o.id DESC LIMIT 40',args);
    const moves=session?await p.query<Row[]>('SELECT id,order_id,happened_at,type,amount,handover_status,handed_over_at FROM cash_register_transactions WHERE cash_register_session_id=? AND rider_id=? ORDER BY happened_at,id',[session.id,rider]):[];
    const sum=(type:string,handover?:string)=>decimal(moves.filter(m=>m.type===type&&(!handover||m.handover_status===handover)).reduce((n,m)=>n+ledgerCents(m.amount),0n));
    const held=sum('cash_sale','held'),delivered=sum('cash_sale','delivered'),other=sum('other_sale');
    const opening=String(session?.opening_float??'0.00'),carry=decimal(ledgerCents(opening)+ledgerCents(held));
    const [balance]=await p.query<Row[]>("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount WHEN direction='debit' THEN -amount ELSE 0 END),0) balance FROM rider_ledger WHERE rider_id=? AND affects_balance=1 AND status='posted'",[rider]);
    const [rates]=await p.query<Row[]>('SELECT delivery_rider_pct,delivery_admin_pct FROM setting LIMIT 1');
    let r=Number(rates?.delivery_rider_pct??80),a=Number(rates?.delivery_admin_pct??20);
    r=Math.max(0,r);a=Math.max(0,a);r=r+a<=0?80:Math.abs(r+a-100)>.009?Math.round(r*10000/(r+a))/100:r;
    const shift={session_id:session?.id??null,session_status:session?.status??'',opening_float:opening,
      expected_cash:session?.expected_cash??'0.00',counted_cash:session?.counted_cash??'0.00',discrepancy:session?.discrepancy??'0.00',
      received_total:decimal(ledgerCents(held)+ledgerCents(delivered)+ledgerCents(other)),
      received_cash:decimal(ledgerCents(held)+ledgerCents(delivered)),received_other:other,cash_held:held,cash_delivered:delivered,
      cash_to_carry:carry,recharge_balance:balance?.balance??'0.00',rider_pct:r,sales_count:moves.filter(m=>['cash_sale','other_sale'].includes(String(m.type))).length,
      chart:cashChart(moves,moves.some(m=>m.type==='opening_float')?'0.00':opening,carry)};
    return {from:bounds?.start_at,to:bounds?.end_at,earned_total:total?.earned??'0.00',orders_count:Number(total?.orders_count??0),orders,shift};
  }
  async report(authorization: string | undefined, from: unknown, to: unknown) {
    const [start,end]=commissionDateRange(from,to);
    const rider=Number((await this.auth.authenticate('rider',authorization)).profile_id), p=this.db.connectionPool();
    const [totals]=await p.query<Row[]>(`SELECT COALESCE(SUM(CASE WHEN type='cash_sale' THEN amount ELSE 0 END),0) cash_collected,
      COALESCE(SUM(CASE WHEN type='cash_sale' AND handover_status='held' THEN amount ELSE 0 END),0) cash_held,
      COALESCE(SUM(CASE WHEN type='cash_sale' AND handover_status='delivered' THEN amount ELSE 0 END),0) cash_delivered,
      COALESCE(SUM(CASE WHEN type='other_sale' THEN amount ELSE 0 END),0) other_collected
      FROM cash_register_transactions WHERE rider_id=? AND happened_at BETWEEN ? AND ?`,[rider,start+' 00:00:00',end+' 23:59:59']);
    const [earned]=await p.query<Row[]>(`SELECT COALESCE(SUM(s.rider_amount),0) earned,COUNT(*) orders_count FROM order_fee_splits s
      JOIN orders o ON o.id=s.order_id WHERE s.rider_id=? AND LOWER(o.status)='completed' AND s.reversed_at IS NULL
      AND COALESCE(o.updated_at,o.order_date,s.created_at) BETWEEN ? AND ?`,[rider,start+' 00:00:00',end+' 23:59:59']);
    const sessions=await p.query<Row[]>('SELECT id,status,opened_at,closed_at,opening_float,expected_cash,counted_cash,discrepancy FROM cash_register_sessions WHERE rider_id=? AND opened_at BETWEEN ? AND ? ORDER BY opened_at DESC',[rider,start+' 00:00:00',end+' 23:59:59']);
    const movements=await p.query<Row[]>('SELECT id,order_id,happened_at,type,amount,handover_status,handed_over_at,reason FROM cash_register_transactions WHERE rider_id=? AND happened_at BETWEEN ? AND ? ORDER BY happened_at DESC,id DESC LIMIT 200',[rider,start+' 00:00:00',end+' 23:59:59']);
    const sum=(field:string)=>decimal(sessions.reduce((n,s)=>n+ledgerCents(s[field]??'0'),0n));
    const opening=sum('opening_float');
    return { from:start,to:end,...totals,opening_float_total:opening,expected_cash_total:sum('expected_cash'),
      sessions_count:sessions.length,earned_total:earned?.earned??'0.00',orders_count:Number(earned?.orders_count??0),sessions,movements,
      chart:cashChart(movements,opening,decimal(ledgerCents(totals?.cash_held??'0')+ledgerCents(opening))) };
  }
  async wallet(authorization: string | undefined) {
    const client=Number((await this.auth.authenticate('client',authorization)).profile_id);
    const [row]=await this.db.connectionPool().query<Row[]>('SELECT wallet FROM client WHERE id=?',[client]);
    return { balance:row?.wallet??'0.00' };
  }
  async issues(authorization: string | undefined, kind: MobileKind) {
    await this.auth.authenticate(kind,authorization);
    const rows=await this.db.connectionPool().query<Row[]>('SELECT id,code,title_en,title_es FROM order_issue_reasons WHERE is_enabled=1 ORDER BY sort_order,id');
    const defaults=[
      ['ongoing','Issue with an ongoing order','Problema con un pedido en curso'],
      ['payment','Payment issue with my order','Problema de pago con el pedido'],
      ['address','Address wrong','Dirección incorrecta'],['other','Other','Otro']
    ];
    return rows.length?rows.map(r=>({...r,id:String(r.id)})):
      defaults.map(([code,title_en,title_es])=>({id:code,code,title_en,title_es}));
  }
}
