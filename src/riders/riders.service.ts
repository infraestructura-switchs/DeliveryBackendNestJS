import { BadRequestException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { RIDER_QUERIES as Q } from './rider-queries.js';

type Row = Record<string,unknown>;
export function ledgerJsonRow(row:Row):Row {
  return Object.fromEntries(Object.entries(row).map(([key,value])=>[key,typeof value==='bigint'?value.toString():value]));
}
export function riderPresence(online:unknown,seconds:unknown,staleMinutes:unknown){
  const age=seconds===null||seconds===undefined?null:Math.max(0,Math.floor(Number(seconds)/60));
  const configured=Number(staleMinutes??5);
  const threshold=Math.max(1,Number.isFinite(configured)?Math.floor(configured):5);
  return {presence:Number(online)===1?(age!==null&&Number.isFinite(age)&&age<=threshold?'active':'stale'):'offline',
    age_minutes:age!==null&&Number.isFinite(age)?age:null};
}
function localSqlTime(zone:unknown){try{
  if(typeof zone!=='string')throw new Error();
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
  const p=(k:string)=>parts.find(x=>x.type===k)!.value;return `${p('year')}-${p('month')}-${p('day')} ${p('hour')}:${p('minute')}:${p('second')}`;
}catch{throw new ServiceUnavailableException('Zona horaria inválida');}}
export function riderBoxInput(value:unknown) {
  if(!value || typeof value!=='object' || Array.isArray(value)) throw new BadRequestException();
  const b=value as Row;
  if(Object.keys(b).some(k=>!['rider_id','delivery_box_id'].includes(k)))throw new BadRequestException();
  return [positiveId(b.rider_id),positiveId(b.delivery_box_id)] as const;
}
@Injectable()
export class RidersService {
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase){}
  async list(kind:Exclude<keyof typeof Q,'riderMap'>) { return this.db.select<Row>(Q[kind]); }
  async map(){const settings=await this.db.select<Row>(Q.presenceSettings);
    const now=localSqlTime(settings[0]?.timezone??'America/Bogota');
    const rows=await this.db.select<Row>(Q.riderMap,[now]);
    return rows.map(r=>{const {location_age_seconds,...rest}=ledgerJsonRow(r);
      return {...rest,active_orders:Number(r.active_orders),...riderPresence(r.a_status,location_age_seconds,settings[0]?.rider_presence_stale_min)};});}
  async ledger(id:number) {
    const riders=await this.db.select<Row>(Q.ledgerRider,[id]);
    if(!riders.length)throw new NotFoundException();
    const [summary,moves,currency]=await Promise.all([
      this.db.select<Row>(Q.ledgerSummary,[id]),this.db.select<Row>(Q.ledgerMoves,[id]),this.ledgerCurrency()
    ]);
    return {rider:ledgerJsonRow(riders[0]!),summary:ledgerJsonRow(summary[0]??{}),moves:moves.map(ledgerJsonRow),currency};
  }
  private async ledgerCurrency(){
    const [table,column,legacy]=await Promise.all([this.db.select<Row>(Q.ledgerCurrencyTable),
      this.db.select<Row>(Q.ledgerCurrencyColumn),this.db.select<Row>(Q.ledgerLegacyCurrency)]);
    if(Number(table[0]?.present)>0){
      const [currencies,ids]=await Promise.all([this.db.select<Row>(Q.ledgerCurrencies),
        Number(column[0]?.present)>0?this.db.select<Row>(Q.ledgerCurrencyId):Promise.resolve([])]);
      const row=currencies.find(c=>String(c.id)===String(ids[0]?.currency_id))??currencies[0];
      if(row)return ledgerJsonRow(row);
    }
    return {currency_symbol:String(legacy[0]?.currency??'$'),currency_position:'left',no_of_decimal:2,thousand_separator:',',decimal_separator:'.'};
  }
  private fail(e:unknown):never {
    if(e instanceof HttpException)throw e;
    throw new ServiceUnavailableException('No se pudo completar la operación');
  }
  async status(id:number,value:unknown) {
    if(![0,1].includes(value as number))throw new BadRequestException();
    try {await this.writer.transaction(async c=>{
      const rows=await c.execute('SELECT id FROM rider WHERE id=? FOR UPDATE',[id]) as Row[];
      if(!rows.length)throw new NotFoundException();
      await c.execute('UPDATE rider SET status=? WHERE id=?',[value,id]);
    });return {ok:true};}catch(e){return this.fail(e);}
  }
  async saveBox(value:unknown,id?:number) {
    const [rider,box]=riderBoxInput(value);
    try {await this.writer.transaction(async c=>{
      const r=await c.execute('SELECT id FROM rider WHERE id=? FOR UPDATE',[rider]) as Row[];
      const b=await c.execute("SELECT delivery_box_id FROM delivery_box WHERE delivery_box_id=? AND status='Activo' FOR UPDATE",[box]) as Row[];
      if(!r.length||!b.length)throw new BadRequestException('Referencia inválida');
      if(id) {
        const rows=await c.execute('SELECT delivery_box_by_rider_id FROM delivery_box_by_rider WHERE delivery_box_by_rider_id=? FOR UPDATE',[id]) as Row[];
        if(!rows.length)throw new NotFoundException();
        await c.execute("UPDATE delivery_box_by_rider SET rider_id=?,delivery_box_id=?,status='Activo',updated_at=NOW() WHERE delivery_box_by_rider_id=?",[rider,box,id]);
      } else await c.execute("INSERT INTO delivery_box_by_rider(rider_id,delivery_box_id,status,created_at,updated_at) VALUES (?,?,'Activo',NOW(),NOW())",[rider,box]);
    });return {ok:true};}catch(e){return this.fail(e);}
  }
  async deactivateBox(id:number) {
    try {await this.writer.transaction(async c=>{
      const rows=await c.execute('SELECT delivery_box_by_rider_id FROM delivery_box_by_rider WHERE delivery_box_by_rider_id=? FOR UPDATE',[id]) as Row[];
      if(!rows.length)throw new NotFoundException();
      await c.execute("UPDATE delivery_box_by_rider SET status='Inactivo',updated_at=NOW() WHERE delivery_box_by_rider_id=?",[id]);
    });return {ok:true};}catch(e){return this.fail(e);}
  }
}
