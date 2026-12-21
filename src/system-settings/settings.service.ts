import { TransactionOutcomeUnknown } from '../database/rate-write-database.js';
import { SystemMediaService } from '../system-media/system-media.service.js';
import { systemImageUrl } from '../system-media/system-media.controller.js';
import type { CatalogUpload } from '../catalog/image-validation.js';
import { BadRequestException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { SETTINGS_QUERIES as Q } from './settings.queries.js';
import type { PoolConnection } from 'mariadb';
import { resolvePhpActor } from '../system-admin/admin-identity.js';
type Row=Record<string,unknown>;
const invalid=():never=>{throw new BadRequestException('Datos inválidos');};
// Store only formatting tags without attributes. Existing content is retained
// when unchanged, so an unrelated settings edit does not rewrite legacy HTML.
export function institutionalHtml(value:string){
  const tags=new Set(['p','div','br','strong','b','em','i','u','ul','ol','li','h2','h3','blockquote']);
  return value.replace(/<[^>]*>|[<>]/g,token=>{
    const match=/^<(\/?)([a-z0-9]+)\s*\/?>$/i.exec(token);
    if(match&&tags.has(match[2]!.toLowerCase()))return '<'+match[1]+match[2]!.toLowerCase()+'>';
    return token.replace(/</g,'&lt;').replace(/>/g,'&gt;');
  });
}
export const operationalKeys=['rider_max_open_orders','sla_pending_min','sla_asignado_min','sla_processing_min','rider_presence_stale_min'] as const;
const operationalUpdate='UPDATE setting SET rider_max_open_orders=?,sla_pending_min=?,sla_asignado_min=?,sla_processing_min=?,rider_presence_stale_min=? WHERE id=?';
function text(v:unknown,max=65535,required=false){if(typeof v!=='string'||v.length>max||(required&&!v.trim()))return invalid();return v;}
function int(v:unknown,min=0,max=2147483647){if((typeof v!=='number'&&typeof v!=='string')||!/^\d+$/.test(String(v)))return invalid();
  const n=Number(v);if(!Number.isSafeInteger(n)||n<min||n>max)return invalid();return n;}
export function settingsValues(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value))return invalid();
  const b=value as Row,keys=['currency','timezone','o_min','tax','title','maintaince','privacy_policy','about_us','contact_us','terms','default_city_id','order_city_ids','secrets','operational','currency_id','commission'];
  if(Object.keys(b).some(k=>!keys.includes(k))||!Array.isArray(b.order_city_ids))return invalid();
  const zone=text(b.timezone,100,true);try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{return invalid();}
  const city=int(b.default_city_id),cities=[...new Set(b.order_city_ids.map(v=>int(v,1)))];
  if(city&&cities.length&&!cities.includes(city))cities.push(city);
  const secrets:Record<string,string>={};
  if(b.secrets!==undefined){
    if(!b.secrets||typeof b.secrets!=='object'||Array.isArray(b.secrets))return invalid();
    for(const [k,v] of Object.entries(b.secrets)){
      if(!['one_key','one_hash','r_key','r_hash'].includes(k))return invalid();
      const value=text(v,65535);if(value.trim()&&value!=='XXXX')secrets[k]=value.trim();
    }
  }
  let operational:number[]|undefined;
  if(b.operational!==undefined){
    if(!b.operational||typeof b.operational!=='object'||Array.isArray(b.operational))return invalid();
    const fields=b.operational as Row;
    if(Object.keys(fields).some(k=>!operationalKeys.includes(k as typeof operationalKeys[number])))return invalid();
    operational=operationalKeys.map(k=>int(fields[k],1));
  }
  let commission:{rider:number;admin:number;note:string}|undefined;
  if(b.commission!==undefined){
    if(!b.commission||typeof b.commission!=='object'||Array.isArray(b.commission))return invalid();
    const c=b.commission as Row;
    if(Object.keys(c).some(k=>!['rider','admin','note'].includes(k)))return invalid();
    const pct=(v:unknown)=>{
      const s=String(v);if(!/^\d{1,3}(?:\.\d{1,2})?$/.test(s))return invalid();
      const n=Number(s);if(n>100)return invalid();return Math.round(n*100);
    };
    const rider=pct(c.rider),admin=pct(c.admin);
    if(rider+admin!==10000)return invalid();
    commission={rider:rider/100,admin:admin/100,note:text(c.note??'',191)};
  }
  return {commission,currencyId:b.currency_id===undefined?undefined:int(b.currency_id,1),secrets,operational,currency:text(b.currency,100,true),zone,min:int(b.o_min),tax:int(b.tax),title:text(b.title,65535,true),
    maintenance:int(b.maintaince,0,1),privacy:text(b.privacy_policy),about:text(b.about_us),contact:text(b.contact_us),
    terms:text(b.terms),city,cities};
}
export function paymentValues(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value))return invalid();
  const b=value as Row;if(Object.keys(b).some(k=>!['credentialTitle','credentialValue','status'].includes(k)))return invalid();
  return [text(b.credentialTitle,65535,true),text(b.credentialValue,100000,true),int(b.status,0,1)] as const;
}
@Injectable()
export class SystemSettingsService{
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase,private readonly media:SystemMediaService){}
  async settings(){
    const row=(await this.db.select<Row>(Q.settingsPublic))[0];
    if(!row)return null;
    const {logo,favicon,...fields}=row;
    const columns=await this.db.select<Row>(Q.operationalColumns);
    const operationalRow=columns.length===operationalKeys.length?(await this.db.select<Row>(Q.operationalValues))[0]:undefined;
    const operational=operationalRow?Object.fromEntries(operationalKeys.map(k=>[k,Number(operationalRow[k])])):null;
    const [currencyColumn]=await this.db.select<Row>(Q.currencyColumn);
    const currencyId=currencyColumn?Number((await this.db.select<Row>(Q.currencyId))[0]?.currency_id??0):undefined;
    const commissionColumns=await this.db.select<Row>(Q.commissionColumns);
    const commissionRow=commissionColumns.length===2?(await this.db.select<Row>(Q.commissionValues))[0]:undefined;
    const commission=commissionRow?{rider:Number(commissionRow.delivery_rider_pct),admin:Number(commissionRow.delivery_admin_pct),note:''}:null;
    const publicFields=Object.fromEntries(Object.entries(fields).map(([key,value])=>
      [key,typeof value==='bigint'?value.toString():value]));
    return {...publicFields,...(currencyId===undefined?{}:{currency_id:currencyId}),commission,operational,id:Number(row.id),default_city_id:Number(row.default_city_id),logoUrl:systemImageUrl(logo),faviconUrl:systemImageUrl(favicon)};
  }
  async cities(){return (await this.db.select<Row>(Q.settingsCities)).map(r=>({...r,city_id:Number(r.city_id)}));}
  async currencies(){
    const [table]=await this.db.select<Row>(Q.currencyTable);
    if(Number(table?.present??0)<1)return [];
    return (await this.db.select<Row>(Q.currencies)).map(row=>({...row,id:Number(row.id)}));
  }
  async payments(){return (await this.db.select<Row>(Q.paymentPublic)).map(({img,...r})=>({...r,id:Number(r.id),imageUrl:systemImageUrl(img)}));}
  private async write(fn:(c:PoolConnection)=>Promise<void>){
    try{await this.writer.transaction(fn);return {ok:true};}
    catch(e){if(e instanceof HttpException)throw e;throw new ServiceUnavailableException('No fue posible completar la operación');}
  }
  async updateSettings(value:unknown,files:Record<string,CatalogUpload[]|undefined>={},actorId?:number){
    const v=settingsValues(value);
    const refs:Record<string,string>={};
    try{
      for(const key of ['logo','favicon'])if(files[key]?.[0])refs[key]=await this.media.save('settings',files[key]![0]!);
      return await this.write(async c=>{
      const settings=await c.execute('SELECT id,privacy_policy,about_us,contact_us,terms FROM setting ORDER BY id LIMIT 1 FOR UPDATE') as Row[];
      if(!settings.length)throw new NotFoundException();
      if(v.commission){
        if(!actorId||!Number.isSafeInteger(actorId)||actorId<1)throw new BadRequestException('Administrador inválido');
        const columns=await c.execute(Q.commissionColumns) as Row[];
        if(columns.length!==2)throw new ServiceUnavailableException('Comisiones no disponibles');
        const previous=await c.execute(Q.commissionValues) as Row[];
        if(!previous.length)throw new NotFoundException();
        const oldRider=Number(previous[0]!.delivery_rider_pct),oldAdmin=Number(previous[0]!.delivery_admin_pct);
        const {rider,admin,note}=v.commission;
        if(oldRider!==rider||oldAdmin!==admin){
          const audit=await c.execute(Q.commissionAudit) as Row[];
          if(Number(audit[0]?.present??0)<1)throw new ServiceUnavailableException('Auditoría de comisión no disponible');
          const actor=await resolvePhpActor(c,actorId);
          await c.execute('UPDATE setting SET delivery_rider_pct=?,delivery_admin_pct=? WHERE id=?',[rider,admin,settings[0]!.id]);
          await c.execute('INSERT INTO setting_commission_audit(admin_id,rider_pct_from,rider_pct_to,admin_pct_from,admin_pct_to,note,created_at) VALUES (?,?,?,?,?,?,NOW())',
            [actor.id,oldRider,rider,oldAdmin,admin,note]);
        }
      }
      let currency=v.currency;
      if(v.currencyId!==undefined){
        const currencies=await c.execute('SELECT currency_symbol FROM currencies WHERE id=?',[v.currencyId]) as Row[];
        if(!currencies.length)throw new BadRequestException('Moneda inválida');
        currency=String(currencies[0]!.currency_symbol);
        const column=await c.execute(Q.currencyColumn) as Row[];
        if(column.length)await c.execute('UPDATE setting SET currency_id=? WHERE id=?',[v.currencyId,settings[0]!.id]);
      }
      if(v.operational){
        const columns=await c.execute(Q.operationalColumns) as Row[];
        if(columns.length!==operationalKeys.length)throw new ServiceUnavailableException('Configuración operativa no disponible');
        await c.execute(operationalUpdate,[...v.operational,settings[0]!.id]);
      }
      if(v.city||v.cities.length){
        const active=await c.execute("SELECT city_id FROM city WHERE status='Activo'") as Row[];
        const ids=new Set(active.map(r=>Number(r.city_id)));
        if([v.city,...v.cities].some(id=>id&&!ids.has(id)))return invalid();
      }
      const content=(key:string,value:string)=>settings[0]![key]===value?value:institutionalHtml(value);
      await c.execute('UPDATE setting SET currency=?,timezone=?,o_min=?,tax=?,title=?,maintaince=?,privacy_policy=?,about_us=?,contact_us=?,terms=?,default_city_id=?,order_city_ids=? WHERE id=?',
        [currency,v.zone,v.min,v.tax,v.title,v.maintenance,content('privacy_policy',v.privacy),content('about_us',v.about),content('contact_us',v.contact),content('terms',v.terms),v.city,v.cities.join(','),settings[0]!.id]);
      const secretSql:Record<string,string>={one_key:'UPDATE setting SET one_key=? WHERE id=?',one_hash:'UPDATE setting SET one_hash=? WHERE id=?',
        r_key:'UPDATE setting SET r_key=? WHERE id=?',r_hash:'UPDATE setting SET r_hash=? WHERE id=?'};
      const imageSql:Record<string,string>={logo:'UPDATE setting SET logo=? WHERE id=?',favicon:'UPDATE setting SET favicon=? WHERE id=?'};
      for(const [key,value] of Object.entries(v.secrets))await c.execute(secretSql[key]!,[value,settings[0]!.id]);
      for(const [key,value] of Object.entries(refs))await c.execute(imageSql[key]!,[value,settings[0]!.id]);
      });
    }catch(e){if(!(e instanceof TransactionOutcomeUnknown))await Promise.all(Object.values(refs).map(r=>this.media.removeCreated(r).catch(()=>undefined)));throw e;}
  }
  async updatePayment(id:number,value:unknown,file?:CatalogUpload){
    const [title,credential,status]=paymentValues(value);
    const ref=file?await this.media.save('payment',file):undefined;
    try{return await this.write(async c=>{
      const rows=await c.execute('SELECT id FROM payment_list WHERE id=? FOR UPDATE',[id]) as Row[];
      if(!rows.length)throw new NotFoundException();
      await c.execute('UPDATE payment_list SET cred_title=?,cred_value=?,status=? WHERE id=?',[title,credential,status,id]);
      if(ref)await c.execute('UPDATE payment_list SET img=? WHERE id=?',[ref,id]);
    });}catch(e){if(ref&&!(e instanceof TransactionOutcomeUnknown))await this.media.removeCreated(ref).catch(()=>undefined);throw e;}
  }
}
