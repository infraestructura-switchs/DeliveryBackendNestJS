import {ORDER_QUERIES as Q} from './order-queries.js';
import {localDate,orderQuote,matchOrderDestination} from './order-quote.js';
type Row=Record<string,unknown>;
type Query=(sql:string,args:unknown[])=>Promise<Row[]>;
export async function calculateOrderQuote(query:Query,input:{cityId:number;productId:number;areaId:number;address:string;latitude?:unknown;longitude?:unknown}) {
 const [settings,cities,allies,destinations,names,areas]=await Promise.all([
  query(Q.orderQuoteSettings,[]),query(Q.orderQuoteCityActive,[input.cityId]),
  input.productId?query(Q.orderQuoteAllyActive,[input.productId]):Promise.resolve([]),
  input.address?query(Q.orderQuoteDestinations,[input.cityId]):Promise.resolve([]),
  query(Q.orderQuoteCityName,[input.cityId]),input.areaId?query(Q.orderQuoteArea,[input.areaId]):Promise.resolve([])
 ]);
 const today=localDate(String(settings[0]?.timezone??'America/Bogota'));
 const city=cities[0]??(await query(Q.orderQuoteCityFallback,[input.cityId]))[0];
 let ally=allies[0];
 if(ally&&(ally.rate===null||ally.rate===undefined||ally.rate==='')) {
  ally=(await query(Q.orderQuoteAllyFallback,[input.productId]))[0]??ally;
  const date=(v:unknown)=>v instanceof Date?v.toISOString().slice(0,10):String(v??'').slice(0,10);
  if((ally.registed_date&&date(ally.registed_date)>today)||(ally.expirted_date&&date(ally.expirted_date)<today))ally={...ally,rate:null};
 }
 const area=areas[0];
 const quote=orderQuote({address:input.address,today,destinations,ally,city,area,
   cityName:String(names[0]?.city_name??''),latitude:input.latitude,longitude:input.longitude});
 const destination=matchOrderDestination(input.address,today,destinations);
 const id=(value:unknown)=>value==null?null:String(value);
 const provenance={
   destinationRateId:quote.source.startsWith('rate_destination')?id(destination?.rate_destination_id):null,
   cityRateId:quote.source==='rate_city_gps'||quote.source==='ally_gps'||quote.source==='rate_city_base'?id(city?.rate_city_id):null,
   allyRateId:quote.source==='ally_rate'||quote.source==='ally_gps'||quote.source==='rate_city_gps'||quote.source.startsWith('rate_destination')?id(ally?.ally_rate_id):null,
   areaId:quote.source==='area'?id(area?.id):null,
 };
 return {areaValid:!input.areaId||Boolean(area&&Number(area.city_id)===input.cityId),quote,provenance};
}
