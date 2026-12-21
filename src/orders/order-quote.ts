type Row=Record<string,unknown>;
export type QuoteSource='rate_destination_gps'|'rate_destination'|'ally_gps'|'rate_city_gps'|'ally_rate'|'rate_city_base'|'area'|'unavailable';
export function matchOrderDestination(address:string,today:string,destinations:Row[]) {
  const normalized=address.trim().toLocaleLowerCase('es');
  let best:Row|undefined,score=0;
  for(const row of destinations) {
    const description=String(row.description??'').trim().toLocaleLowerCase('es');
    if(!description||!normalized.includes(description))continue;
    const valid=!row.start_date||!row.end_date||(today>=String(row.start_date)&&today<=String(row.end_date));
    const rank=Array.from(description).length*10+(valid?5:0);
    if(rank>score){best=row;score=rank;}
  }
  return best;
}
export function orderQuote(input:{address:string;today:string;destinations:Row[];ally:Row|undefined;city:Row|undefined;area:Row|undefined;cityName?:string;latitude?:unknown;longitude?:unknown}) {
  const {address,today,destinations,ally,city,area}=input;
  const best=matchOrderDestination(address,today,destinations);
  const allyRate=ally?.rate!==null&&ally?.rate!==undefined&&ally?.rate!==''?Number(ally.rate):null;
  const result=(amount:number,source:QuoteSource)=>({fee:(Math.sign(amount)*Math.round((Math.abs(amount)+Number.EPSILON)*100)/100).toFixed(2),source});
  const coordinates=(lat:unknown,lng:unknown):[number,number]|undefined=>{
    if(lat===null||lng===null||lat===undefined||lng===undefined||lat===''||lng==='')return undefined;
    const a=Number(lat),b=Number(lng);return Number.isFinite(a)&&Number.isFinite(b)&&(Math.abs(a)>.0001||Math.abs(b)>.0001)?[a,b]:undefined;
  };
  const target=coordinates(input.latitude,input.longitude);
  const centers:Record<string,[number,number]>={'tulua':[4.08466,-76.19536],'tuluá':[4.08466,-76.19536],'buga':[3.90083,-76.30194],'guadalajara de buga':[3.90083,-76.30194]};
  const allyOrigin=coordinates(ally?.ally_lat,ally?.ally_lng);
  const origin=allyOrigin??centers[String(input.cityName??'').trim().toLocaleLowerCase('es')];
  const km=()=>{
    if(!target||!origin)return null;
    const rad=(n:number)=>n*Math.PI/180,[a,b]=origin,[c,d]=target;
    const h=Math.sin(rad(c-a)/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(rad(d-b)/2)**2;
    return Math.ceil(6371*2*Math.atan2(Math.sqrt(Math.min(1,h)),Math.sqrt(Math.max(0,1-h))));
  };
  const distance=km();
  if(best&&distance!==null)return result(Math.max(Number(best.base_value??0)+distance*Number(best.additional??0),allyRate??-Infinity),'rate_destination_gps');
  if(best)return result(Math.max(Number(best.base_value),allyRate??-Infinity),'rate_destination');
  if(distance!==null&&city)return result((allyRate??Number(city.base_value??0))+distance*Number(city.additional??0),allyOrigin?'ally_gps':'rate_city_gps');
  if(allyRate!==null)return result(allyRate,'ally_rate');
  if(city)return result(Number(city.base_value),'rate_city_base');
  if(area)return result(Number(area.dcharge),'area');
  return {fee:null,source:'unavailable' as const};
}
export function localDate(timezone:string) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const get=(type:string)=>parts.find(p=>p.type===type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
