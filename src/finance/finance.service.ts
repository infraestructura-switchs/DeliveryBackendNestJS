import { isIsolatedManualLab } from '../config/isolated-manual-lab.js';
import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { resolvePhpActor } from '../system-admin/admin-identity.js';
import { FINANCE_QUERIES as Q } from './finance-queries.js';
import {postRecharge} from './recharge-ledger.js';

type Row=Record<string,unknown>;
export function reportDates(zone:string,now=new Date()) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const part=(key:string)=>parts.find(p=>p.type===key)!.value;
  const today=[part('year'),part('month'),part('day')].join('-');
  const day=new Date(today+'T00:00:00Z');day.setUTCDate(day.getUTCDate()-7);
  return {today,weekAgo:day.toISOString().slice(0,10)};
}
export function rechargeInput(value:unknown) {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException();
  const b=value as Row;
  if(Object.keys(b).some(k=>!['rider_id','status'].includes(k))||!['Validado','Rechazado'].includes(String(b.status)))throw new BadRequestException();
  return {rider:positiveId(b.rider_id),status:String(b.status)};
}
@Injectable()
export class FinanceService {
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase){}
  private ledgerEnabled(){
    if(isIsolatedManualLab()) return process.env.RECHARGE_LEDGER_TEST_ENABLED==='true';
    return process.env.NODE_ENV==='test'&&process.env.RECHARGE_LEDGER_TEST_ENABLED==='true'&&
      process.env.DB_HOST==='127.0.0.1'&&process.env.DB_PORT==='3339'&&process.env.DB_NAME==='delivery_qa'&&
      !!process.env.DB_WRITE_USER&&!!process.env.DB_WRITE_PASSWORD_FILE&&!!process.env.DB_USER&&process.env.DB_WRITE_USER!==process.env.DB_USER;
  }
  async list(){return (await this.db.select<Row>(Q.rechargeList)).map(r=>({...r,can_validate:this.ledgerEnabled()}));}
  async reports(){
    let dates:ReturnType<typeof reportDates>;
    // PHP reports use date() in the PHP runtime timezone.
    try { dates=reportDates(process.env.PHP_REPORT_TIMEZONE ?? Intl.DateTimeFormat().resolvedOptions().timeZone); }
    catch {throw new ServiceUnavailableException('Zona horaria no válida');}
    const {today,weekAgo}=dates;
    const products=async()=>{
      const [table]=await this.db.select<Row>(Q.productTableExists);
      return Number(table?.present??0)>0?this.db.select<Row>(Q.reportProducts):[];
    };
    const [[counts],statuses,riders,topProducts]=await Promise.all([
      this.db.select<Row>(Q.reportCounts,[today,today,today,weekAgo,today,weekAgo]),
      this.db.select<Row>(Q.reportStatuses),this.db.select<Row>(Q.reportRiders),products()]);
    return {createdToday:Number(counts?.created_today??0),completedToday:Number(counts?.completed_today??0),
      cancelledToday:Number(counts?.cancelled_today??0),completedWeek:Number(counts?.completed_week??0),
      salesToday:String(counts?.sales_today??'0'),salesWeek:String(counts?.sales_week??'0'),
      statuses:statuses.map(r=>({status:r.st,count:Number(r.c)})),riders:riders.map(r=>({name:r.name,count:Number(r.completed)})),
      products:topProducts.map(r=>({name:r.product_name,count:Number(r.qty),revenue:String(r.revenue??'0')}))};
  }
  async decide(id:number,value:unknown,actor?:number) {
    const {rider,status}=rechargeInput(value);
    // PHP posts a rider ledger entry on validation. Until that transaction is
    // implemented and verified, never mark a recharge as validated here.
    if(status==='Validado'&&(!this.ledgerEnabled()||!actor))throw new ConflictException('Validación pendiente de integración contable');
    try {
      await this.writer.transaction(async c=>{
        const riders=await c.execute('SELECT id FROM rider WHERE id=? FOR UPDATE',[rider]) as Row[];
        if(!riders.length)throw new NotFoundException();
        const rows=await c.execute('SELECT rider_id,status,amount FROM recharge_deliveryboy WHERE recharge_deliveryboy_id=? FOR UPDATE',[id]) as Row[];
        if(!rows.length||Number(rows[0]!.rider_id)!==rider)throw new NotFoundException();
        if(rows[0]!.status===status)return;
        if(rows[0]!.status!=='Activo')throw new ConflictException('La recarga ya fue procesada');
        await c.execute('UPDATE recharge_deliveryboy SET status=? WHERE recharge_deliveryboy_id=? AND rider_id=?',[status,id,rider]);
        if(status==='Validado'){
          const totals=await c.execute("SELECT SUM(amount) AS total FROM recharge_deliveryboy WHERE rider_id=? AND status='Validado'",[rider]) as Row[];
          await c.execute('UPDATE recharge_deliveryboy SET total=? WHERE recharge_deliveryboy_id=?',[totals[0]!.total,id]);
          const phpActor=await resolvePhpActor(c,actor!);
          await postRecharge(c,rider,id,rows[0]!.amount,phpActor.id);
        }
      });
      return {ok:true};
    }catch(e){if(e instanceof HttpException)throw e;throw new ServiceUnavailableException('No se pudo completar la operación');}
  }
}
