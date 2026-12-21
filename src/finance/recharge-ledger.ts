import {ConflictException} from '@nestjs/common';
import type {PoolConnection} from 'mariadb';
type Row=Record<string,unknown>;

// MariaDB DECIMAL values are returned as strings. Keep arithmetic in cents.
export function ledgerCents(value:unknown):bigint {
  const match=/^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if(!match)throw new ConflictException('Importe contable inválido');
  const cents=BigInt(match[2]!)*100n+BigInt((match[3]??'').padEnd(2,'0'));
  return match[1]?-cents:cents;
}
export async function postRecharge(c:PoolConnection,rider:number,id:number,amount:unknown,actor:number){
  const cents=ledgerCents(amount);
  if(cents<=0n||!Number.isSafeInteger(actor)||actor<=0)throw new ConflictException('Recarga inválida');
  const duplicate=await c.execute("SELECT id FROM rider_ledger WHERE recharge_id=? AND type='recharge' AND status='posted' LIMIT 1 FOR UPDATE",[id]) as Row[];
  if(!duplicate.length){
    await c.execute(`INSERT INTO rider_ledger (rider_id,recharge_id,type,direction,amount,affects_balance,status,payment_method,note,created_by_type,created_by,created_at)
      VALUES (?,?,'recharge','credit',?,1,'posted','','Recarga validada','admin',?,NOW())`,[rider,id,String(amount),actor]);
  }
  const pending=await c.execute("SELECT id,amount FROM rider_ledger WHERE rider_id=? AND type='delivery_rider_fee' AND status='pending' ORDER BY id ASC FOR UPDATE",[rider]) as Row[];
  for(const row of pending){
    const [balance]=await c.execute(`SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount ELSE 0 END),0)
      -COALESCE(SUM(CASE WHEN direction='debit' THEN amount ELSE 0 END),0) AS bal
      FROM rider_ledger WHERE rider_id=? AND affects_balance=1 AND status='posted'`,[rider]) as Row[];
    if(ledgerCents(balance?.bal??'0')<ledgerCents(row.amount))break;
    await c.execute("UPDATE rider_ledger SET status='posted' WHERE id=?",[row.id]);
  }
}
