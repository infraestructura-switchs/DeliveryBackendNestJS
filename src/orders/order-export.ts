import {BadRequestException,Controller,Get,Header,Injectable,Query,UseGuards} from '@nestjs/common';
import {ReadDatabase} from '../database/read-database.js';
import {PermissionGuard,RequirePermission,SessionGuard} from '../auth/auth.guard.js';
import {exportOrdersSql,exportProductsSql} from './order-export.queries.js';
type Row=Record<string,unknown>;
export function exportFilter(start:unknown,end:unknown,status:unknown){
 const date=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
   !Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!date(start)||!date(end)||String(start)>String(end)||typeof status!=='string'||!['pending','completed'].includes(status))throw new BadRequestException('Filtro inválido');
 return [String(start),String(end),String(status)] as const;
}
export function exportRows(orders:Row[],products:Row[]){
 const groups=new Map<string,Row[]>();
 for(const p of products){const key=String(p.order_id);groups.set(key,[...(groups.get(key)??[]),p]);}
 const str=(v:unknown)=>String(v??'');
 return orders.map((o,i)=>{
  const items=groups.get(String(o.id))??[];const labels=items.filter(p=>str(p.product_name).trim()).slice(0,8).map(p=>{
   const variant=str(p.variant_label).trim(),qty=Math.max(1,Number(p.quantity)||1);
   return str(p.product_name).trim()+(variant?' ('+variant+')':'')+(qty>1?' ×'+qty:'');
  });
  const extra=items.length-labels.length;
  const currency=str(o.currency),amount=(v:unknown)=>str(v)+' '+currency;
  const address=o.address_id!=null?[o.hno,o.society,o.landmark].map(str).join(',')+','+str(o.area)+'-'+str(o.pincode):str(o.fallback_address);
  return {serial:i+1,order_date:str(o.order_date),id:Number(o.id),customer_name:str(o.address_name??o.user_name),customer_address:address,
   customer_email:str(o.user_email),customer_mobile:str(o.user_mobile),product_name:labels.join(', ')+(extra>0&&labels.length?' +'+extra:''),
   total:amount(o.total),delivery_charge:amount(o.area_charge??o.base_value),coupon_discount:amount(o.cou_amt),
   rider_name:str(o.rider_name),rider_mobile:str(o.rider_mobile),rider_email:str(o.rider_email),rider_address:str(o.rider_address),
   status:str(o.status).replace(/^./,c=>c.toUpperCase())};
 });
}

@Injectable()
export class OrderExportService {
 constructor(private readonly db:ReadDatabase){}
 async list(start:unknown,end:unknown,status:unknown){
  const [a,b,s]=exportFilter(start,end,status);
  const params=[a,b,s];
  const orders=await this.db.select<Row>(exportOrdersSql,params);
  if(!orders.length)return [];
  const products=await this.db.select<Row>(exportProductsSql,params);
  return exportRows(orders,products);
 }
}
@Controller('api/order-export') @UseGuards(SessionGuard,PermissionGuard)
export class OrderExportController {
 constructor(private readonly service:OrderExportService){}
 @Get() @Header('Cache-Control','no-store') @RequirePermission('reports.read')
 list(@Query('start') start:unknown,@Query('end') end:unknown,@Query('status') status:unknown){return this.service.list(start,end,status);}
}
