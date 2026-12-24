import { isIsolatedManualLab } from '../config/isolated-manual-lab.js';
import { logTransaction } from '../observability/request-observability.js';
import { retryRolledBackOrderDeadlock } from './order-deadlock-retry.js';
import { BadRequestException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ReadDatabase } from '../database/read-database.js';
import { resolvePhpActor } from '../system-admin/admin-identity.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { ORDER_QUERIES as Q } from './order-queries.js';
import { calculateOrderQuote } from './order-quote-data.js';
import { orderAddressLine } from './order-lines.js';
import {createOrderTransaction,type CreateOrderInput} from './order-create-transaction.js';
import {createOrderAddress,parseOrderAddress} from './order-address-create.js';
import {assignOrder,changeOrderStatus} from './order-lifecycle.js';
import {insertOrderClient,parseOrderClient,prepareOrderClient} from './order-client-create.js';
type Row=Record<string,unknown>;
type DistanceStatus='ready'|'coordinates-required'|'geocoding-pending'|'order-no-gps'|'order-not-found'|'no-online-gps-riders';

export function coordGpsToKm(lat1:number,lon1:number,lat2:number,lon2:number) {
  const rad=(degrees:number)=>degrees*Math.PI/180;
  const dLat=rad(lat1)-rad(lat2),dLon=rad(lon1)-rad(lon2);
  const a=Math.sin(dLat/2)**2+Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(dLon/2)**2;
  return 6371.0*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}

function distanceBody(value:unknown):Row {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException();
  const body=value as Row;
  if(Object.keys(body).some(k=>!['oid','address','city','latitudDestino','longitudDestino','search_riders'].includes(k)))throw new BadRequestException();
  if(body.search_riders!==undefined&&body.search_riders!==true)throw new BadRequestException();
  if(['oid','address','city','latitudDestino','longitudDestino'].some(k=>body[k]!==undefined&&typeof body[k]!=='string'))throw new BadRequestException();
  return body;
}

@Injectable()
export class OrdersService {
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase){}
  private labWritesEnabled() {
    if(isIsolatedManualLab()) return process.env.ORDER_WRITES_ENABLED==='true';
    return process.env.NODE_ENV==='test' && process.env.ORDER_WRITES_ENABLED==='true' && process.env.DB_HOST==='127.0.0.1' &&
      !!process.env.DB_WRITE_USER && !!process.env.DB_WRITE_PASSWORD_FILE && !!process.env.DB_USER &&
      process.env.DB_WRITE_USER!==process.env.DB_USER &&
      ((process.env.DB_PORT==='3338' && process.env.DB_NAME==='delivery_test') ||
       (process.env.DB_PORT==='3339' && process.env.DB_NAME==='delivery_qa'));
  }
  async create(value:unknown,actorId:number) {
    if(!this.labWritesEnabled())throw new ServiceUnavailableException('Guardado no disponible en este entorno');
    if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException();
    const b=value as Row;
    if(Object.keys(b).some(k=>!['clientId','addressId','paymentId','areaId','date','time','timing','tax','delivery','lines'].includes(k))||
      typeof b.date!=='string'||typeof b.time!=='string'||!['immediate','on_delivery'].includes(String(b.timing))||
      typeof b.tax!=='number'||typeof b.delivery!=='number'||!Number.isFinite(b.tax)||!Number.isFinite(b.delivery)||
      !Array.isArray(b.lines)||!b.lines.length||b.lines.length>200)throw new BadRequestException();
    const lines=b.lines.map((l:unknown)=>{
      if(!l||typeof l!=='object'||Array.isArray(l))throw new BadRequestException();
      const r=l as Row;
      if(Object.keys(r).some(k=>!['productId','variant','quantity'].includes(k))||
        typeof r.variant!=='string'||r.variant.length>255||typeof r.quantity!=='number'||
        !Number.isSafeInteger(r.quantity)||r.quantity<1||r.quantity>2147483647)throw new BadRequestException();
      return {productId:positiveId(r.productId),variant:r.variant,quantity:r.quantity};
    });
    const input:CreateOrderInput={clientId:positiveId(b.clientId),addressId:positiveId(b.addressId),paymentId:positiveId(b.paymentId),
      ...(b.areaId?{areaId:positiveId(b.areaId)}:{}),date:b.date,time:b.time,timing:b.timing as CreateOrderInput['timing'],tax:b.tax,delivery:b.delivery,lines};
    try{return await retryRolledBackOrderDeadlock(() => this.writer.transaction(async c=>createOrderTransaction(c,input,await resolvePhpActor(c,actorId))),
      error => logTransaction('retry_deadlock', error));}
    catch(e){return this.fail(e);}
  }
  list(){return this.db.select<Row>(Q.orderList);}
  map(){return this.db.select<Row>(Q.orderMap);}
  async addresses(uid:number) {
    const rows=await this.db.select<Row>(Q.orderClientAddresses,[uid]);
    return rows.map(row=>({...Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='bigint'?v.toString():v])),line:orderAddressLine(row)}));
  }
  async saveAddress(uid:number,value:unknown) {
    if(!this.labWritesEnabled())throw new ServiceUnavailableException('Guardado no disponible en este entorno');
    const input=parseOrderAddress(value);
    try{return await this.writer.transaction(c=>createOrderAddress(c,uid,input));}catch(e){return this.fail(e);}
  }
  async createClient(value:unknown) {
    if(!this.labWritesEnabled())throw new ServiceUnavailableException('Guardado no disponible en este entorno');
    const input=parseOrderClient(value),credentials=await prepareOrderClient();
    try{return await this.writer.transaction(c=>insertOrderClient(c,input,credentials));}catch(e){return this.fail(e);}
  }
  distanceOptions(){return this.db.select<Row>(Q.distanceOptions);}
  async formOptions() {
    const [clients,cities,settings,areas,categories,products,payments,variants,documents]=await Promise.all([
      this.db.select<Row>(Q.orderFormClients), this.db.select<Row>(Q.orderFormCities),
      this.db.select<Row>(Q.orderFormSettings), this.db.select<Row>(Q.orderFormAreas),
      this.db.select<Row>(Q.orderFormCategories), this.db.select<Row>(Q.orderFormProducts),
      this.db.select<Row>(Q.orderFormPayments),
      this.db.select<Row>(Q.orderFormVariants),this.db.select<Row>(Q.orderFormDocuments),
    ]);
    const allowed=String(settings[0]?.order_city_ids??'').split(',')
      .map(value=>Number.parseInt(value,10)||0).filter(Boolean);
    const jsonRows=(rows:Row[])=>rows.map(row=>Object.fromEntries(
      Object.entries(row).map(([key,value])=>[key,typeof value==='bigint'?value.toString():value])));
    const displayVariants=jsonRows(variants);
    for(const p of products) {
      if(variants.some(v=>String(v.product_id)===String(p.id)))continue;
      const labels=String(p.pgms??'').split('$;'),prices=String(p.pprice??'').split('$;');
      for(let i=0;i<Math.max(labels.length,prices.length);i++) {
        const label=(labels[i]??'').trim(),price=(prices[i]??'').trim();
        if(!label&&!price)continue;
        displayVariants.push({id:'legacy-'+String(p.id)+'-'+i,product_id:String(p.id),label,price:price||'0',qty_on_hand:null});
      }
    }
    return {clients:jsonRows(clients),cities:jsonRows(allowed.length?cities.filter(city=>allowed.includes(Number(city.city_id))):cities),
      defaultCityId:String(settings[0]?.default_city_id??0),areas:jsonRows(areas),categories:jsonRows(categories),
      products:jsonRows(products),payments:jsonRows(payments),variants:displayVariants,documents:jsonRows(documents),canCreate:this.labWritesEnabled()};
  }
  async deliveryQuote(value:unknown) {
    if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException();
    const b=value as Row;
    if(Object.keys(b).some(k=>!['cityId','productId','areaId','address','latitude','longitude'].includes(k))||
      typeof b.address!=='string'||b.address.length>1000)throw new BadRequestException();
    if((b.latitude!=null&&(!Number.isFinite(Number(b.latitude))||Math.abs(Number(b.latitude))>90))||
       (b.longitude!=null&&(!Number.isFinite(Number(b.longitude))||Math.abs(Number(b.longitude))>180)))throw new BadRequestException();
    const cityId=positiveId(b.cityId);
    const productId=b.productId?positiveId(b.productId):0,areaId=b.areaId?positiveId(b.areaId):0;
    const {quote,areaValid,provenance}=await calculateOrderQuote((sql,args)=>this.db.select<Row>(sql,args),
      {cityId,productId,areaId,address:b.address,latitude:b.latitude,longitude:b.longitude});
    if(!areaValid)throw new BadRequestException('Área inválida');
    return {...quote,provenance};
  }
  async ratings(){return (await this.db.select<Row>(Q.orderRatings)).map(row=>
    Object.fromEntries(Object.entries(row).map(([key,value])=>[key,typeof value==='bigint'?String(value):value])));}
  async detail(id:number){const rows=await this.db.select<Row>(Q.orderDetail,[id]);if(!rows.length)throw new NotFoundException();return rows[0]!;}
  async detailProducts(id:number) {
    await this.detail(id);
    const rows=await this.db.select<Row>(Q.orderDetailProducts,[id]);if(rows.length)return rows;
    const [legacy]=await this.db.select<Row>(Q.orderDetailLegacy,[id]);if(!legacy)return [];
    const split=(key:string)=>String(legacy[key]??'').split('$;');
    const names=split('pname'),prices=split('pprice'),qtys=split('qty'),ids=split('pid');
    const variants=String(legacy.ptype??'')?split('ptype'):split('cid');
    return Array.from({length:Math.max(names.length,prices.length,qtys.length,ids.length)},(_,i)=>{
      const quantity=Math.max(1,Number.parseInt(qtys[i]??'1',10)||1),unit_price=Number(prices[i]??0)||0;
      return {id:i+1,product_id:Number(ids[i]??0)||0,product_name:names[i]??'',variant_label:variants[i]??'',quantity,unit_price,amount:Math.round(unit_price*quantity*100)/100};
    });
  }
  async detailHistory(id:number){await this.detail(id);return this.db.select<Row>(Q.orderDetailHistory,[id]);}
  async riderDistances(value:unknown) {
    const body=distanceBody(value),orderId=body.oid&&body.oid!=='0'?positiveId(body.oid):0;
    let latitude:number|null=null,longitude:number|null=null,info='',warning:DistanceStatus|undefined;
    if(orderId){
      const orders=await this.db.select<Row>(Q.distanceOrder,[orderId]);
      if(!orders.length) warning='order-not-found';
      else {
        const order=orders[0]!;
        const lat=Number(order.latitude),lon=Number(order.longitude);
        if(order.latitude&&order.longitude&&(Math.abs(lat)>0.0001||Math.abs(lon)>0.0001)){
          latitude=lat;longitude=lon;info=String(order.oid||('#'+String(order.id)))+' — '+String(order.address||'');
        }else warning='order-no-gps';
      }
    }
    if(body.latitudDestino!==undefined&&body.longitudDestino!==undefined&&body.latitudDestino!==''&&body.longitudDestino!==''){
      latitude=Number(body.latitudDestino);longitude=Number(body.longitudDestino);
      if(!Number.isFinite(latitude)||!Number.isFinite(longitude))throw new BadRequestException('Coordenadas inválidas');
      if(!info)info=`${latitude}, ${longitude}`;
    }
    if(latitude===null||longitude===null){
      if(typeof body.address==='string'&&body.address.trim()&&body.search_riders===true)
        return {status:'geocoding-pending' as DistanceStatus,warning,info:'',ranked:[]};
      return {status:(warning??'coordinates-required') as DistanceStatus,info:'',ranked:[]};
    }
    const candidates=await this.db.select<Row>(Q.distanceRiders);
    const ranked=candidates.map(row=>({
      id:row.id,name:row.name,mobile:row.mobile,neighborhood:row.neighborhood,
      active_orders:Number(row.active_orders),
      distance_km:coordGpsToKm(latitude!,longitude!,Number(row.latitude),Number(row.longitude)),
    })).sort((a,b)=>a.distance_km-b.distance_km);
    return {status:(ranked.length?'ready':'no-online-gps-riders') as DistanceStatus,warning,info,ranked};
  }
  async candidates(id:number){await this.detail(id);const rows=await this.db.select<Row>(Q.orderCandidates);
    return rows.map(r=>({...r,active_orders:Number(r.active_orders)}));}
  private fail(e:unknown):never {
    if(e instanceof HttpException)throw e;
    throw new ServiceUnavailableException('No se pudo completar la operación');
  }
  async status(id:number,status:unknown,actor:number) {
    if(!this.labWritesEnabled())throw new ServiceUnavailableException('Guardado no disponible en este entorno');
    if(typeof status!=='string')throw new BadRequestException();
    try {await this.writer.transaction(async c=>changeOrderStatus(c,id,status,(await resolvePhpActor(c,actor)).id));return {ok:true};}catch(e){return this.fail(e);}
  }
  async assign(id:number,value:unknown,actor:number) {
    if(!this.labWritesEnabled())throw new ServiceUnavailableException('Guardado no disponible en este entorno');
    const rider=positiveId(value);
    try {await this.writer.transaction(async c=>assignOrder(c,id,rider,(await resolvePhpActor(c,actor)).id));return {ok:true};}catch(e){return this.fail(e);}
  }
}
