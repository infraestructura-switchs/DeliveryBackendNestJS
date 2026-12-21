export type CatalogVariant={id:number;label:string;price:number;qty_on_hand:number|null};
export type OrderLineInput={productId:number;variant:string;quantity:number};
export function orderAddressLine(row:Record<string,unknown>) {
 const text=(key:string)=>String(row[key]??'').trim();
 const raw=text('hno'),hno=raw==='-'||raw==='—'?'':raw;
 const street=[hno,text('society')].filter(Boolean).join(' ');
 const area=text('area'),pin=text('pincode'),landmark=text('landmark');
 const line=[street,area&&area.toLowerCase()!==street.toLowerCase()?area:'',pin==='0'?'':pin].filter(Boolean).join(', ');
 return landmark?(line?line+' ('+landmark+')':landmark):line;
}
export function resolveOrderLine(input:OrderLineInput, variants:CatalogVariant[]) {
  if(!Number.isSafeInteger(input.quantity)||input.quantity<1||!variants.length) return null;
  // PHP selects the first available presentation when the label is absent or unmatched.
  const chosen=variants.find(v=>v.label===input.variant.trim())??variants[0]!;
  return {variantId:chosen.id,variantLabel:chosen.label,quantity:input.quantity,
    unitPrice:chosen.price,amount:Math.round((chosen.price*input.quantity+Number.EPSILON)*100)/100};
}
export function planOrderStock(lines:{variantId:number;quantity:number}[], stock:Map<number,number|null>) {
  const totals=new Map<number,number>();
  for(const line of lines) if(line.variantId>0) totals.set(line.variantId,(totals.get(line.variantId)??0)+line.quantity);
  const changes:{variantId:number;delta:number}[]=[];
  for(const [variantId,quantity] of totals) {
    const available=stock.get(variantId);
    if(available===undefined)return null;
    if(available===null)continue;
    if(available<quantity)return null;
    changes.push({variantId,delta:-quantity});
  }
  return changes;
}
