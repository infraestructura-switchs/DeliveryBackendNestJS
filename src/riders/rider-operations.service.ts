import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { RIDER_QUERIES as Q } from './rider-queries.js';
import { ledgerJsonRow } from './riders.service.js';
type Row=Record<string,unknown>;
const invalid=():never=>{throw new BadRequestException('Datos inválidos');};
function object(v:unknown,keys:string[]):Row{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))return invalid();return v as Row;}
function ledgerId(v:string){if(!/^[1-9]\d{0,18}$/.test(v)||BigInt(v)>9223372036854775807n)return invalid();return v;}
export function capInput(v:unknown){const b=object(v,['rider_id','allowed_max','reason','expires_at']);
  const rider=positiveId(b.rider_id),max=positiveId(b.allowed_max);
  if(typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>500||typeof b.expires_at!=='string'||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(b.expires_at))return invalid();
  const date=new Date(b.expires_at);if(!Number.isFinite(date.getTime())||date.getTime()<=Date.now())return invalid();
  return {rider,max,reason:b.reason.trim(),date};}
function sqlDate(date:Date,zone:string){try{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date);
  const p=(k:string)=>parts.find(x=>x.type===k)!.value;return `${p('year')}-${p('month')}-${p('day')} ${p('hour')}:${p('minute')}:${p('second')}`;
}catch{throw new ServiceUnavailableException('Zona horaria inválida');}}
const phpZone=()=>process.env.PHP_REPORT_TIMEZONE ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
@Injectable()
export class RiderOperationsService {
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase){}
  async caps(){const base=await this.db.select<Row>(Q.capBase);
    const [active,riders]=await Promise.all([this.db.select<Row>(Q.capActive,[sqlDate(new Date(),phpZone())]),this.db.select<Row>(Q.capRiders)]);
    return {base:Math.max(1,Number(base[0]?.rider_max_open_orders??3)),active:active.map(ledgerJsonRow),riders:riders.map(ledgerJsonRow)};}
  private async write(fn:Parameters<RateWriteDatabase['transaction']>[0]){try{await this.writer.transaction(fn);return {ok:true};}
    catch(e){if(e instanceof HttpException)throw e;throw new ServiceUnavailableException('No se pudo completar la operación');}}
  async waive(rider:number,id:string,value:unknown){const b=object(value,['note']);const note=b.note??'';
    if(typeof note!=='string'||note.length>500)return invalid();const key=ledgerId(id);
    return this.write(async c=>{
      const riders=await c.execute('SELECT id FROM rider WHERE id=? FOR UPDATE',[rider]) as Row[];
      if(!riders.length)throw new NotFoundException();
      const rows=await c.execute('SELECT note,status FROM rider_ledger WHERE id=? AND rider_id=? FOR UPDATE',[key,rider]) as Row[];
      if(!rows.length)throw new NotFoundException();if(rows[0]!.status!=='pending')throw new ConflictException('Movimiento ya procesado');
      if(note.trim()){const combined=[String(rows[0]!.note??''),note.trim()].filter(Boolean).join(' / ');
        await c.execute("UPDATE rider_ledger SET status='waived',note=? WHERE id=? AND rider_id=? AND status='pending'",[combined,key,rider]);}
      else await c.execute("UPDATE rider_ledger SET status='waived' WHERE id=? AND rider_id=? AND status='pending'",[key,rider]);
    });}
  async createCap(value:unknown,actor:number){const a=capInput(value);if(!Number.isSafeInteger(actor)||actor<1)return invalid();
    return this.write(async c=>{
      const riders=await c.execute('SELECT id FROM rider WHERE id=? AND status=1 FOR UPDATE',[a.rider]) as Row[];
      if(!riders.length)throw new NotFoundException();
      const settings=await c.execute('SELECT rider_max_open_orders,timezone FROM setting ORDER BY id LIMIT 1 FOR UPDATE') as Row[];
      if(!settings.length)throw new ServiceUnavailableException('Configuración no disponible');
      const base=Math.max(1,Number(settings[0]!.rider_max_open_orders??3));
      if(a.max<=base)return invalid();
      const expires=sqlDate(a.date,phpZone());
      await c.execute('INSERT INTO rider_order_cap_exceptions(rider_id,allowed_max,reason,approved_by,expires_at,created_at) VALUES (?,?,?,?,?,NOW())',[a.rider,a.max,a.reason,actor,expires]);
    });}
  async revokeCap(id:number){return this.write(async c=>{
    const rows=await c.execute('SELECT id,revoked_at FROM rider_order_cap_exceptions WHERE id=? FOR UPDATE',[id]) as Row[];
    if(!rows.length)throw new NotFoundException();if(rows[0]!.revoked_at)throw new ConflictException('Excepción revocada');
    await c.execute('UPDATE rider_order_cap_exceptions SET revoked_at=NOW() WHERE id=? AND revoked_at IS NULL',[id]);
  });}
}
