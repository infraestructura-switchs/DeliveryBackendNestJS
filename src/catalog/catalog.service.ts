import { isIsolatedManualLab } from '../config/isolated-manual-lab.js';
import { TransactionOutcomeUnknown } from '../database/rate-write-database.js';
import { BadRequestException, HttpException, Injectable, NotFoundException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import type { PoolConnection } from 'mariadb';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { CATALOG_QUERIES } from '../database/f07b-queries.js';
import { CatalogMedia } from './catalog-media.js';
import { previewCatalogCsv, prepareCatalogCsv } from './csv-preview.js';
import type { CatalogFiles, CatalogUpload } from './image-validation.js';
import { NOTIFICATION_IMAGE, NOTIFICATION_TEMPLATES } from './notification-templates.js';
export function catalogWritesEnabled(env:NodeJS.ProcessEnv):boolean {
    if(isIsolatedManualLab(env)) return env.CATALOG_WRITES_ENABLED==='true';
  return env.NODE_ENV==='test' && env.CATALOG_WRITES_ENABLED==='true' && env.DB_HOST==='127.0.0.1' &&
    !!env.DB_WRITE_USER && !!env.DB_WRITE_PASSWORD_FILE && !!env.DB_USER && env.DB_WRITE_USER!==env.DB_USER &&
    ((env.DB_PORT==='3337' && env.DB_NAME==='delivery_test') || (env.DB_PORT==='3339' && env.DB_NAME==='delivery_qa'));
}
function requireCatalogWrites():void {
  if(!catalogWritesEnabled(process.env))throw new ServiceUnavailableException('Guardado no disponible en este entorno');
}
export function catalogImageCountAllowed(count:number,creating:boolean):boolean {
  return Number.isSafeInteger(count) && count>=0 && (!creating||count<=3);
}
export type CatalogKind = 'categories'|'subcategories'|'products'|'timeslots';
type Row = Record<string,unknown>;
export function catalogKind(v:string):CatalogKind {
  if(v!=='categories'&&v!=='subcategories'&&v!=='products'&&v!=='timeslots')throw new NotFoundException();
  return v;
}
function bad():never {throw new BadRequestException('Datos inválidos');}
function str(v:unknown,required=true):string {
  if(typeof v!=='string'||v.length>65535||(required&&!v.trim()))return bad();
  return v;
}
function integer(v:unknown, positive=false):number {
  if((typeof v!=='string'&&typeof v!=='number')||!/^\d+$/.test(String(v)))return bad();
  const n=Number(v);if(!Number.isSafeInteger(n)||n>2147483647||(positive&&n<1))return bad();return n;
}
function signedInteger(v:unknown):number {
  if((typeof v!=='string'&&typeof v!=='number')||!/^-?\d+$/.test(String(v)))return bad();
  const n=Number(v);if(!Number.isSafeInteger(n)||n< -2147483648||n>2147483647)return bad();return n;
}
function bit(v:unknown):number {const n=integer(v);if(n!==0&&n!==1)return bad();return n;}
export function catalogId(v:string):number {return integer(v,true);}
function time(v:unknown) {const s=str(v);if(!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(s))return bad();return s;}
function object(v:unknown):Row {if(!v||typeof v!=='object'||Array.isArray(v))return bad();return v as Row;}
const fields:Record<CatalogKind,readonly string[]> = {
  categories:['catname'], subcategories:['cat_id','name'], timeslots:['mintime','maxtime'],
  products:['pname','sname','allyid','cid','sid','stock','snoti','status','popular','psdesc','pgms','pprice','discount'],
};
export function validateCatalog(kind:CatalogKind,value:unknown):Row {
  const b=object(value);if(Object.keys(b).some(k=>!fields[kind].includes(k)))return bad();
  if(kind==='categories')return {catname:str(b.catname)};
  if(kind==='subcategories')return {cat_id:integer(b.cat_id,true),name:str(b.name)};
  if(kind==='timeslots')return {mintime:time(b.mintime),maxtime:time(b.maxtime)};
  return {pname:str(b.pname),sname:str(b.sname),allyid:integer(b.allyid,true),cid:integer(b.cid,true),
    sid:integer(b.sid,true),stock:bit(b.stock),snoti:bit(b.snoti),status:bit(b.status),popular:bit(b.popular),
    psdesc:str(b.psdesc),pgms:str(b.pgms),pprice:str(b.pprice),discount:signedInteger(b.discount)};
}
const SQL = {
 categories:{lock:'SELECT id,catimg FROM category WHERE id=? FOR UPDATE',
  create:'INSERT INTO category(catname,catimg) VALUES (?,?)',
  update:'UPDATE category SET catname=?,catimg=? WHERE id=?',remove:'DELETE FROM category WHERE id=?'},
 subcategories:{lock:'SELECT id,img FROM subcategory WHERE id=? FOR UPDATE',
  create:'INSERT INTO subcategory(cat_id,name,img) VALUES (?,?,?)',
  update:'UPDATE subcategory SET cat_id=?,name=?,img=? WHERE id=?',remove:'DELETE FROM subcategory WHERE id=?'},
 products:{lock:'SELECT id,pimg,prel FROM product WHERE id=? FOR UPDATE',
  create:'INSERT INTO product(pname,pimg,prel,sname,allyid,cid,sid,psdesc,pgms,pprice,date,status,stock,discount,popular) VALUES (?,?,?,?,?,?,?,?,?,?,NOW(),?,?,?,?)',
  update:'UPDATE product SET pname=?,pimg=?,prel=?,sname=?,allyid=?,cid=?,sid=?,psdesc=?,pgms=?,pprice=?,status=?,stock=?,discount=?,popular=? WHERE id=?',
  remove:'DELETE FROM product WHERE id=?'},
 timeslots:{lock:'SELECT id FROM timeslot WHERE id=? FOR UPDATE',
  create:'INSERT INTO timeslot(mintime,maxtime) VALUES (?,?)',
  update:'UPDATE timeslot SET mintime=?,maxtime=? WHERE id=?',remove:'DELETE FROM timeslot WHERE id=?'},
} as const;
const NOTI='INSERT INTO noti(title,msg,img,date) VALUES (?,?,?,NOW())';
function args(kind:CatalogKind,b:Row,main:string,related:string):unknown[] {
  if(kind==='categories')return [b.catname,main];
  if(kind==='subcategories')return [b.cat_id,b.name,main];
  if(kind==='timeslots')return [b.mintime,b.maxtime];
  return [b.pname,main,related,b.sname,b.allyid,b.cid,b.sid,b.psdesc,b.pgms,b.pprice,b.status,b.stock,b.discount,b.popular];
}
@Injectable()
export class CatalogService {
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase,private readonly media:CatalogMedia) {}
  async list(kind:CatalogKind) {
    const rows=await this.db.select<Row>(CATALOG_QUERIES[kind]);
    if(kind==='products') {
      const [variants,discounts]=await Promise.all([
        this.db.select<Row>(CATALOG_QUERIES.productVariants),
        this.db.select<Row>(CATALOG_QUERIES.productDiscounts)
      ]);
      const byProduct=(items:Row[])=>{
        const map=new Map<string,Row[]>();
        for(const item of items){const key=String(item.product_id);const group=map.get(key)??[];group.push(item);map.set(key,group);}
        return map;
      };
      const v=byProduct(variants),d=byProduct(discounts);
      return rows.map((r,i)=>({...r,serial:i+1,variants:v.get(String(r.id))??legacyVariants(r),discounts:d.get(String(r.id))??[]}));
    }
    return rows.map((r,i)=>({...r,serial:i+1,
      ...(kind==='categories'?{subcategory_count:Number(r.subcategory_count)}:{}),
      ...(kind==='subcategories'?{product_count:Number(r.product_count)}:{})}));
  }
  async options() {
    const [categories,subcategories,allies]=await Promise.all([
      this.db.select<Row>(CATALOG_QUERIES.categoryOptions),this.db.select<Row>(CATALOG_QUERIES.subcategoryOptions),
      this.db.select<Row>(CATALOG_QUERIES.allyOptions)]);
    return {categories,subcategories,allies};
  }
  private async notify(c:PoolConnection,b:Row,op:'create'|'update') {
    if(b.snoti!==1)return;
    if(process.env.CATALOG_NOTIFICATION_MODE!=='local'||(!isIsolatedManualLab()&&process.env.NODE_ENV!=='test'))
      throw new ServiceUnavailableException('Entrega externa no habilitada en el laboratorio');
    const t=NOTIFICATION_TEMPLATES[op],name=String(b.pname);
    await c.execute(NOTI,[t.title.replace('{product}',name),t.msg.replace('{product}',name),NOTIFICATION_IMAGE]);
    // The isolated laboratory records the notification without external delivery.
  }
  private async error(e:unknown):Promise<never> {
    if(e instanceof HttpException)throw e;
    const n=(e as {errno?:number})?.errno;
    if(n===1451)return Promise.reject(new ConflictException('El registro tiene dependencias'));
    if(n===1452||n===1264||n===1366||n===1406)return Promise.reject(new BadRequestException('Datos inválidos'));
    throw new ServiceUnavailableException('No fue posible completar la operación');
  }
  async save(kind:CatalogKind,body:unknown,files:CatalogFiles,id?:number) {
    if(kind==='products')requireCatalogWrites();
    const raw=object(body);
    const {variants:variantJson,discounts:discountJson,...base}=raw;
    if(kind==='products' && (typeof variantJson!=='string'||typeof discountJson!=='string'))return bad();
    if(kind!=='products' && (variantJson!==undefined||discountJson!==undefined))return bad();
    const b=validateCatalog(kind,base), created:string[]=[];
    const allowed=kind==='products'?['pimg','prel']:kind==='timeslots'?[]:['f_up'];
    if(Object.keys(files).some(k=>!allowed.includes(k)))return bad();
    const mainFile=files[kind==='products'?'pimg':'f_up']?.[0];
    const relatedFiles=files.prel||[];
    if(kind==='products'&&!catalogImageCountAllowed(relatedFiles.length,!id))return bad();
    if(!id&&kind!=='timeslots'&&!mainFile)return bad();
    try {
      let uploaded='';
      if(mainFile) {uploaded=await this.media.save(mainFile,'cat',true);created.push(uploaded);}
      const newRelated:string[]=[];
      for(const file of relatedFiles) {const ref=await this.media.save(file,'product',false);created.push(ref);newRelated.push(ref);}
      await this.writer.transaction(async c=>{
        // Serialize taxonomy changes with deletion of their parent records.
        if(kind==='subcategories'||kind==='products') {
          const categoryId=kind==='subcategories'?b.cat_id:b.cid;
          const categories=await c.execute('SELECT id FROM category WHERE id=? FOR UPDATE',[categoryId]) as Row[];
          if(!categories.length)throw new ConflictException('La categoría no existe');
          if(kind==='products') {
            const subcategories=await c.execute('SELECT id,cat_id FROM subcategory WHERE id=? FOR UPDATE',[b.sid]) as Row[];
            if(!subcategories.length||Number(subcategories[0]!.cat_id)!==Number(categoryId))
              throw new ConflictException('La subcategoría no pertenece a la categoría');
          }
        }
        let current:Row={};
        if(id) {
          const rows=await c.execute(SQL[kind].lock,[id]) as Row[];
          if(!rows.length)throw new NotFoundException('Registro no encontrado');
          current=rows[0]!;
        }
        const main=uploaded||String(current.catimg||current.img||current.pimg||'');
        const related=newRelated.length?newRelated.join(','):String(current.prel||'');
        const values=args(kind,b,main,related);
        const saved=await c.execute(id?SQL[kind].update:SQL[kind].create,id?[...values,id]:values) as {insertId?:number|bigint};
        if(kind==='products' && typeof variantJson==='string' && typeof discountJson==='string') {
          await syncCatalogDetails(c, id??Number(saved.insertId), variantJson, discountJson);
          const productId=id??Number(saved.insertId);
          if(uploaded||newRelated.length||!id) {
            await c.execute('DELETE FROM product_image WHERE product_id=?',[productId]);
            let order=0;
            if(main)await c.execute('INSERT INTO product_image(product_id,path,is_primary,sort_order) VALUES(?,?,1,?)',[productId,main,order++]);
            for(const ref of related.split(',').map(x=>x.trim()).filter(x=>x&&x!==main))
              await c.execute('INSERT INTO product_image(product_id,path,is_primary,sort_order) VALUES(?,?,0,?)',[productId,ref,order++]);
          }
        }
        if(kind==='products')await this.notify(c,b,id?'update':'create');
      });
      return {ok:true};
    } catch(e) {
      if(!(e instanceof TransactionOutcomeUnknown))await Promise.all(created.map(r=>this.media.removeCreated(r).catch(()=>undefined)));
      return this.error(e);
    }
  }
  async remove(kind:CatalogKind,id:number) {
    if(kind==='products')requireCatalogWrites();
    try {
      await this.writer.transaction(async c=>{
        const rows=await c.execute(SQL[kind].lock,[id]) as Row[];
        if(!rows.length)throw new NotFoundException('Registro no encontrado');
        if(kind==='products') {
          const history=await c.execute('SELECT id FROM product_stock_move WHERE product_id=? OR variant_id IN (SELECT id FROM product_variant WHERE product_id=?) LIMIT 1',[id,id]) as Row[];
          const orders=await c.execute('SELECT product_id FROM order_products WHERE product_id=? LIMIT 1',[id]) as Row[];
          if(history.length||orders.length)throw new ConflictException('El producto tiene historial y no se puede eliminar');
          await c.execute('DELETE FROM product_variant WHERE product_id=?',[id]);
          await c.execute('DELETE FROM product_image WHERE product_id=?',[id]);
          await c.execute('DELETE FROM product_discount WHERE product_id=?',[id]);
        }
        if(kind==='categories') {
          const children=await c.execute('SELECT id FROM subcategory WHERE cat_id=? LIMIT 1',[id]) as Row[];
          const products=await c.execute('SELECT id FROM product WHERE cid=? LIMIT 1',[id]) as Row[];
          if(children.length||products.length)throw new ConflictException('La categoría tiene registros asociados');
        }
        if(kind==='subcategories') {
          const products=await c.execute('SELECT id FROM product WHERE sid=? LIMIT 1',[id]) as Row[];
          if(products.length)throw new ConflictException('La subcategoría tiene productos asociados');
        }
        await c.execute(SQL[kind].remove,[id]);
      });
      return {ok:true};
    } catch(e) {return this.error(e);}
  }
  async importCsv(files:CatalogFiles[string]|undefined) {
    const file=files?.[0];
    if(!file || !/\.csv$/i.test(file.originalname))throw new BadRequestException('Selecciona un archivo CSV');
    const [options,products]=await Promise.all([
      this.options(),this.db.select<Row>(CATALOG_QUERIES.products),
    ]);
    return previewCatalogCsv(file.buffer,options,products);
  }

  async commitCsv(file:CatalogUpload|undefined) {
    requireCatalogWrites();
    if(!file||!/\.csv$/i.test(file.originalname))throw new BadRequestException('Selecciona un archivo CSV');
    try {
      return await this.writer.transaction(async c=>{
        // Revalidate on the write connection. Locks preserve the relationships until commit.
        const categories=await c.execute('SELECT id,catname name FROM category ORDER BY id FOR UPDATE') as Row[];
        const subcategories=await c.execute('SELECT id,cat_id,name FROM subcategory ORDER BY id FOR UPDATE') as Row[];
        const allies=await c.execute("SELECT id,name_ name FROM ally WHERE status='Activo' ORDER BY id FOR UPDATE") as Row[];
        const existing=await c.execute('SELECT id,pname FROM product ORDER BY id FOR UPDATE') as Row[];
        const plan=prepareCatalogCsv(file.buffer,{categories,subcategories,allies},existing);
        if(plan.blocked)throw new ConflictException('El archivo contiene filas que requieren corrección. Valídalo de nuevo.');
        for(const p of plan.products){
          const saved=await c.execute('INSERT INTO product(pname,pimg,prel,sname,allyid,cid,sid,psdesc,pgms,pprice,date,status,stock,discount,popular) VALUES(?,?,?,?,?,?,?,?,?,?,CURDATE(),?,?,?,?)',
            [p.name,p.image,p.related,p.seller,p.allyId,p.category,p.subcategory,p.description,p.labels.join('$;'),p.prices.join('$;'),p.status,p.stock,p.discount,p.popular]) as {insertId:number|bigint};
          const id=Number(saved.insertId);
          for(const [i,label] of p.labels.entries())await c.execute('INSERT INTO product_variant(product_id,label,price,qty_on_hand,sort_order,status) VALUES(?,?,?,NULL,?,1)',[id,label,p.prices[i],i]);
          let order=0;
          for(const ref of [p.image,...p.related.split(',').map(v=>v.trim())].filter(Boolean))
            await c.execute('INSERT INTO product_image(product_id,path,is_primary,sort_order) VALUES(?,?,?,?)',[id,ref,order===0?1:0,order++]);
          if(p.discount>0)await c.execute('INSERT INTO product_discount(product_id,variant_id,percent,starts_on,ends_on,status) VALUES(?,NULL,?,CURDATE(),NULL,1)',[id,p.discount]);
        }
        return {imported:plan.products.length};
      });
    } catch(e){return this.error(e);}
  }

}
function parseDetails(json:string):Row[] {
  let value:unknown;
  try {value=JSON.parse(json);} catch {return bad();}
  if(!Array.isArray(value)||value.length>200)return bad();
  return value.map(object);
}
function decimalPrice(value:unknown):string {
  const v=String(value??'');
  if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(v))return bad();
  return v;
}
function dateValue(value:unknown):string {
  const v=String(value??'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)return bad();
  return v;
}
async function syncCatalogDetails(c:PoolConnection,id:number,variantJson:string,discountJson:string) {
  if(!Number.isSafeInteger(id)||id<1)return bad();
  const variants=parseDetails(variantJson).map(v=>({
    id:integer(v.id??0), label:str(v.label), price:decimalPrice(v.price),
    qty:v.qty_on_hand==null||v.qty_on_hand===''?null:integer(v.qty_on_hand)
  }));
  const discounts=parseDetails(discountJson).map(d=>{
    const start=dateValue(d.starts_on),end=d.ends_on?dateValue(d.ends_on):null;
    const percent=Number(d.percent);
    if(!Number.isFinite(percent)||percent<0||percent>100||(end&&end<start))return bad();
    return {id:integer(d.id??0),percent,start,end};
  });
  const existing=await c.execute('SELECT id,qty_on_hand FROM product_variant WHERE product_id=? FOR UPDATE',[id]) as Row[];
  const old=new Map(existing.map(r=>[Number(r.id),r]));
  const kept=new Set<number>();
  for(const [order,v] of variants.entries()) {
    let vid=v.id;
    const previous=old.get(vid);
    if(vid && (!previous||kept.has(vid)))return bad();
    if(vid)await c.execute('UPDATE product_variant SET label=?,price=?,qty_on_hand=?,sort_order=?,status=1 WHERE id=? AND product_id=?',[v.label,v.price,v.qty,order,vid,id]);
    else {
      const result=await c.execute('INSERT INTO product_variant(product_id,label,price,qty_on_hand,sort_order,status) VALUES(?,?,?,?,?,1)',[id,v.label,v.price,v.qty,order]) as {insertId:number|bigint};
      vid=Number(result.insertId);
    }
    kept.add(vid);
    const before=previous?.qty_on_hand==null?null:Number(previous.qty_on_hand);
    if(v.qty!==null && before!==v.qty)await c.execute('INSERT INTO product_stock_move(variant_id,product_id,order_id,qty_delta,reason,note) VALUES(?,?,NULL,?,?,?)',[vid,id,v.qty-(before??0),before===null?'initial':'adjust','admin']);
  }
  for(const vid of old.keys())if(!kept.has(vid)) {
    const history=await c.execute('SELECT id FROM product_stock_move WHERE variant_id=? LIMIT 1',[vid]) as Row[];
    if(history.length)throw new ConflictException('La presentación tiene movimientos de inventario');
    await c.execute('DELETE FROM product_variant WHERE id=? AND product_id=?',[vid,id]);
  }
  const ds=await c.execute('SELECT id FROM product_discount WHERE product_id=? AND variant_id IS NULL FOR UPDATE',[id]) as Row[];
  const known=new Set(ds.map(d=>Number(d.id))),keep=new Set<number>();
  for(const d of discounts) {
    if(d.id&&(!known.has(d.id)||keep.has(d.id)))return bad();
    if(d.id) {
      await c.execute('UPDATE product_discount SET percent=?,starts_on=?,ends_on=?,status=1 WHERE id=? AND product_id=?',[d.percent,d.start,d.end,d.id,id]);keep.add(d.id);
    } else await c.execute('INSERT INTO product_discount(product_id,variant_id,percent,starts_on,ends_on,status) VALUES(?,NULL,?,?,?,1)',[id,d.percent,d.start,d.end]);
  }
  for(const did of known)if(!keep.has(did))await c.execute('DELETE FROM product_discount WHERE id=? AND product_id=?',[did,id]);
  const tracked=variants.filter(v=>v.qty!==null);
  const stock=!tracked.length?null:variants.some(v=>v.qty===null||v.qty>0)?1:0;
  const labels=variants.map(v=>v.label.replace(/\$;/g,' ')).join('$;');
  const prices=variants.map(v=>String(Number(v.price))).join('$;');
  const active=await c.execute('SELECT percent FROM product_discount WHERE product_id=? AND variant_id IS NULL AND status=1 AND starts_on<=CURDATE() AND (ends_on IS NULL OR ends_on>=CURDATE()) ORDER BY starts_on DESC,id DESC LIMIT 1',[id]) as Row[];
  await c.execute('UPDATE product SET pgms=?,pprice=?,stock=COALESCE(?,stock),discount=? WHERE id=?',[labels,prices,stock,Math.round(Number(active[0]?.percent??0)),id]);
}
function legacyVariants(row:Row):Row[] {
  const labels=String(row.pgms??'').split('$;'),prices=String(row.pprice??'').split('$;');
  return Array.from({length:Math.max(labels.length,prices.length)},(_,i)=>({
    id:0,product_id:row.id,label:(labels[i]??'').trim(),price:(prices[i]??'').trim(),qty_on_hand:null,sort_order:i,status:1
  })).filter(v=>v.label!==''||v.price!=='');
}
