import { ConflictException } from '@nestjs/common';
import type { PoolConnection } from 'mariadb';
import { ledgerCents } from './recharge-ledger.js';

type Row = Record<string, unknown>;
const query = (c: PoolConnection, sql: string, args: unknown[] = []) => c.execute(sql, args) as Promise<Row[]>;
export function cashMethod(label: string) {
  const value = label.trim().toLowerCase();
  return !value || ['efectivo', 'cash', 'contado', 'cod', 'contra entrega', 'contraentrega'].some(s => value.includes(s));
}
export function cashChart(movements:Record<string,unknown>[], opening:unknown, onHand:unknown) {
  const points:{t:string;label:string;delta:number;balance:number;kind:string}[]=[];
  const num=(n:bigint)=>Number(n)/100;
  const time=(v:unknown)=>v instanceof Date?v.toISOString().replace('T',' ').slice(0,19):String(v??'');
  const sorted=[...movements].sort((a,b)=>time(a.happened_at).localeCompare(time(b.happened_at))||Number(a.id)-Number(b.id));
  let running=0n, incoming=0n, outgoing=0n;
  const initial=ledgerCents(opening??'0'), hand=ledgerCents(onHand??'0');
  const point=(t:string,label:string,delta:bigint,kind:string)=>points.push({t,label,delta:num(delta),balance:num(running),kind});
  if (!sorted.some(m=>m.type==='opening_float') && (initial!==0n||hand>0n)) {
    running=initial; incoming+=initial>0n?initial:0n; point('','Fondo',initial,'float');
  }
  for (const m of sorted) {
    const amount=ledgerCents(m.amount??'0'), type=String(m.type??'');
    if (amount<=0n) continue;
    const t=time(m.happened_at), order=String(m.order_id??'0'), label=order&&order!=='0'?'#'+order:type;
    if (type==='opening_float') { running+=amount; incoming+=amount; point(t,'Fondo',amount,'float'); continue; }
    if (['cash_sale','other_sale','cash_in'].includes(type)) { running+=amount; incoming+=amount; point(t,label,amount,'in'); }
    else if (type==='cash_out') { running-=amount; outgoing+=amount; point(t,label,-amount,'out'); }
    if (type==='cash_sale'&&m.handover_status==='delivered') {
      running-=amount; outgoing+=amount; point(time(m.handed_over_at??m.happened_at),label,-amount,'out');
    }
  }
  return {balance_on_hand:num(hand>0n?hand:running>0n?running:0n),total_in:num(incoming),total_out:num(outgoing),points};
}
// orders.total is DECIMAL(20,6); PHP rounds the stored value to cents.
export function orderTotalCents(value: unknown) {
  const m=/^(\d+)(?:\.(\d+))?$/.exec(String(value));
  if (!m) throw new ConflictException('Total inválido');
  const fraction=(m[2]??'').padEnd(3,'0');
  return BigInt(m[1]!)*100n+BigInt(fraction.slice(0,2))+(Number(fraction[2])>=5?1n:0n);
}
export function settlement(total: unknown, received: unknown, cash: boolean) {
  const due = orderTotalCents(total), paid = ledgerCents(received);
  if (due < 0n || paid < due || (!cash && paid !== due)) throw new ConflictException('Importe recibido inválido');
  const decimal = (n: bigint) => (n / 100n).toString() + '.' + (n % 100n).toString().padStart(2, '0');
  return { total: decimal(due), received: decimal(paid), change: decimal(paid - due), kept: decimal(due) };
}

// Caller holds the rider and order locks throughout the transaction.
export async function openMobileCash(c: PoolConnection, rider: number, opening = '0.00') {
  const [open] = await query(c, "SELECT * FROM cash_register_sessions WHERE rider_id=? AND status='open' ORDER BY id DESC LIMIT 1 FOR UPDATE", [rider]);
  if (open) return open;
  const [pending] = await query(c, "SELECT id FROM cash_register_sessions WHERE rider_id=? AND status='pending_approval' LIMIT 1 FOR UPDATE", [rider]);
  if (pending) throw new ConflictException('Caja pendiente de aprobación');
  let [register] = await query(c, 'SELECT id,is_active FROM cash_registers WHERE rider_id=? LIMIT 1 FOR UPDATE', [rider]);
  if (!register) {
    const [profile] = await query(c, 'SELECT name FROM rider WHERE id=?', [rider]);
    const name = String(profile?.name ?? '').trim();
    const result = await c.execute('INSERT INTO cash_registers (rider_id,name,is_active,created_at,updated_at) VALUES (?,?,1,NOW(),NOW())',
      [rider, name ? 'Caja ' + name : 'Caja rider #' + rider]) as { insertId: bigint };
    register = { id: result.insertId, is_active: 1 };
  }
  const result = await c.execute("INSERT INTO cash_register_sessions (cash_register_id,rider_id,opened_by,opened_at,opening_float,expected_cash,counted_cash,discrepancy,status,created_at,updated_at) VALUES (?,?,?,NOW(),?,?,0,0,'open',NOW(),NOW())",
    [register.id, rider, rider, opening, opening]) as { insertId: bigint };
  if (ledgerCents(opening) > 0n) await c.execute("INSERT INTO cash_register_transactions (cash_register_session_id,rider_id,happened_at,type,reason,amount,running_amount,handover_status,created_by,created_at,updated_at) VALUES (?,?,NOW(),'opening_float','Opening float',?,?,'n_a',?,NOW(),NOW())",
    [result.insertId,rider,opening,opening,rider]);
  return { id: result.insertId, opening_float: opening, expected_cash: opening, status: 'open' };
}
export async function refreshMobileCash(c: PoolConnection, sessionId: unknown) {
  const [s] = await query(c, 'SELECT opening_float FROM cash_register_sessions WHERE id=? FOR UPDATE', [sessionId]);
  const [a] = await query(c, "SELECT COALESCE(SUM(CASE WHEN type='cash_sale' THEN amount ELSE 0 END),0) sales,COALESCE(SUM(CASE WHEN type IN ('cash_in','opening_float') THEN amount ELSE 0 END),0) cash_in,COALESCE(SUM(CASE WHEN type='cash_out' THEN amount ELSE 0 END),0) cash_out FROM cash_register_transactions WHERE cash_register_session_id=?", [sessionId]);
  const opening = ledgerCents(s?.opening_float ?? '0'), incoming = ledgerCents(a?.cash_in ?? '0');
  const cents = opening + ledgerCents(a?.sales ?? '0') + (incoming > opening ? incoming - opening : 0n) - ledgerCents(a?.cash_out ?? '0');
  const negative = cents < 0n, abs = negative ? -cents : cents;
  const expected = (negative ? '-' : '') + (abs / 100n).toString() + '.' + (abs % 100n).toString().padStart(2, '0');
  await c.execute('UPDATE cash_register_sessions SET expected_cash=?,updated_at=NOW() WHERE id=?', [expected,sessionId]);
  return expected;
}
export async function recordMobileCollection(c: PoolConnection, rider: number, order: number, label: string,
  method: string, amounts: ReturnType<typeof settlement>) {
  const [existing] = await query(c, "SELECT id FROM cash_register_transactions WHERE order_id=? AND type IN ('cash_sale','other_sale') LIMIT 1 FOR UPDATE", [order]);
  if (existing) throw new ConflictException('Cobro ya registrado');
  const session = await openMobileCash(c, rider);
  const cash = cashMethod(label + ' ' + method), amount = cash ? amounts.kept : amounts.received;
  const running = ledgerCents(await refreshMobileCash(c, session.id)) + ledgerCents(amount);
  const runningText = (running / 100n).toString() + '.' + (running % 100n).toString().padStart(2, '0');
  const reason = cash ? 'Pedido ' + amounts.total + ' · Recibido ' + amounts.received + ' · Cambio ' + amounts.change : 'Collected: ' + label;
  await c.execute('INSERT INTO cash_register_transactions (cash_register_session_id,rider_id,order_id,happened_at,type,reference,reason,amount,running_amount,handover_status,created_by,created_at,updated_at) VALUES (?,?,?,NOW(),?,?,?,?,?,?,?,NOW(),NOW())',
    [session.id,rider,order,cash ? 'cash_sale' : 'other_sale','order-' + order,reason,amount,runningText,cash ? 'held' : 'n_a',rider]);
  await refreshMobileCash(c, session.id);
}
