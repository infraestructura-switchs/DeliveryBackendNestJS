import { BadRequestException, ConflictException, Controller, Delete, Get, Injectable, NotFoundException, Param, Patch, Post, Put, Body, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { ReadDatabase } from '../database/read-database.js';
import { isIsolatedManualLab } from '../config/isolated-manual-lab.js';

import { REFERENCE, REFERENCE_READ_QUERIES, type Kind } from './reference-data.queries.js';
type Row = Record<string, unknown>;
function requireReferenceWrites() {
  const e=process.env;
  const test=e.NODE_ENV==='test' && e.DB_HOST==='127.0.0.1' &&
    ((e.DB_PORT==='3337' && e.DB_NAME==='delivery_test') || (e.DB_PORT==='3339' && e.DB_NAME==='delivery_qa')) &&
    !!e.DB_USER && !!e.DB_WRITE_USER && e.DB_USER!==e.DB_WRITE_USER && !!e.DB_WRITE_PASSWORD_FILE;
  if(e.REFERENCE_WRITES_ENABLED!=='true' || (!isIsolatedManualLab(e) && !test))
    throw new ServiceUnavailableException('Guardado no disponible en este entorno');
}
function bad(): never { throw new BadRequestException('Datos inválidos'); }
function kindOf(v: string): Kind { if (!Object.hasOwn(REFERENCE, v)) throw new NotFoundException(); return v as Kind; }
function idOf(v: string) { if (!/^[1-9]\d{0,9}$/.test(v) || Number(v)>2147483647) return bad(); return Number(v); }
function clean(kind: Kind, input: unknown): Row {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return bad();
  const b=input as Row, cols=REFERENCE[kind].columns as readonly string[];
  if (Object.keys(b).some(k=>!cols.includes(k))) return bad();
  const text=(k:string,max=191,required=false)=>{const v=b[k]??'';if(typeof v!=='string'||v.length>max||required&&!v.trim())return bad();return v.trim();};
  const flag=(k:string)=>{const v=String(b[k]??'1');if(!['0','1'].includes(v))return bad();return Number(v);};
  const integer=(k:string,defaultValue=0)=>{const v=String(b[k]??defaultValue);if(!/^-?\d+$/.test(v)||!Number.isSafeInteger(Number(v))||Math.abs(Number(v))>2147483647)return bad();return Number(v);};
  if(kind==='issues'){
    const code=text('code',64,true).toLowerCase().replace(/[^a-z0-9_]+/g,'_').replace(/^_+|_+$/g,'').slice(0,64);
    if(!code)return bad();
    return {code,title_en:text('title_en',191,true),title_es:text('title_es',191,true),is_enabled:flag('is_enabled'),sort_order:integer('sort_order')};
  }
  if(kind==='documents')return {code:text('code',191,true),name:text('name',191,true),is_enabled:flag('is_enabled')};
  if(kind==='denominations'){
    const value=String(b.value??''), type=text('type',10);
    if(!/^\d+(\.\d{1,2})?$/.test(value)||Number(value)<=0||!['coin','note','bill'].includes(type))return bad();
    return {name:text('name',191,true),value,type,description:text('description',65535),is_active:flag('is_active'),sort_order:integer('sort_order')};
  }
  const pos=text('currency_position',32)||'left', decimals=integer('no_of_decimal',2), crypto=text('is_cryptocurrency',3)||'no';
  if(!['left','right','left_with_space','right_with_space'].includes(pos)||decimals<0||decimals>6||!['yes','no'].includes(crypto))return bad();
  return {currency_name:text('currency_name',191,true),currency_code:text('currency_code',16,true).toUpperCase(),currency_symbol:text('currency_symbol',32,true),
    currency_position:pos,no_of_decimal:decimals,thousand_separator:text('thousand_separator',8)||',',decimal_separator:text('decimal_separator',8)||'.',
    exchange_rate:text('exchange_rate',64)||null,usd_price:text('usd_price',64)||null,is_cryptocurrency:crypto};
}
@Injectable()
export class ReferenceDataService {
  constructor(private readonly read:ReadDatabase,private readonly write:RateWriteDatabase){}
  async list(kind:string){
    const k=kindOf(kind), rows=await this.read.select<Row>(REFERENCE_READ_QUERIES[Object.keys(REFERENCE).indexOf(k)]!);
    return rows.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,typeof value==='bigint'?String(value):value])));
  }
  async save(kind:string,id:string|undefined,body:unknown){
    requireReferenceWrites();
    const k=kindOf(kind),cfg=REFERENCE[k],data=clean(k,body),target=id===undefined?undefined:idOf(id);
    return this.write.transaction(async c=>{
      const existing=await c.query(`SELECT id FROM ${cfg.table} WHERE id=? FOR UPDATE`,[target??0]) as Row[];
      if(target&&!existing.length)throw new NotFoundException();
      const dupSql=k==='issues'?'code=?':k==='currencies'?'currency_code=?':k==='denominations'?'value=?':'(code=? OR name=?)';
      const dupValues=k==='issues'?[data.code]:k==='currencies'?[data.currency_code]:k==='denominations'?[data.value]:[data.code,data.name];
      const dup=await c.query(`SELECT id FROM ${cfg.table} WHERE ${dupSql} AND id<>? LIMIT 1 FOR UPDATE`,[...dupValues,target??0]) as Row[];
      if(dup.length)throw new ConflictException('El registro ya existe');
      const cols=[...cfg.columns] as string[];
      if(target) await c.execute(`UPDATE ${cfg.table} SET ${cols.map(x=>x+'=?').join(', ')}${k==='currencies'?'':', updated_at=NOW()'} WHERE id=?`,[...cols.map(x=>data[x]),target]);
      else {
        const extra=k==='denominations'?['uuid']:[];const all=[...cols,...extra];
        await c.execute(`INSERT INTO ${cfg.table} (${all.join(', ')}${k==='currencies'?'':', created_at, updated_at'}) VALUES (${all.map(()=>'?').join(', ')}${k==='currencies'?'':', NOW(), NOW()'})`,[...cols.map(x=>data[x]),...(extra.length?[randomUUID()]:[])]);
      }
      return {ok:true};
    });
  }
  async toggle(kind:string,id:string){
    requireReferenceWrites();
    const cfg=REFERENCE[kindOf(kind)],target=idOf(id);
    if(!cfg.toggle)throw new BadRequestException();
    return this.write.transaction(async c=>{
      const r=await c.query(`SELECT id FROM ${cfg.table} WHERE id=? FOR UPDATE`,[target]) as Row[];
      if(!r.length)throw new NotFoundException();
      await c.execute(`UPDATE ${cfg.table} SET ${cfg.toggle}=1-${cfg.toggle}, updated_at=NOW() WHERE id=?`,[target]);return {ok:true};
    });
  }
  async remove(kind:string,id:string){
    requireReferenceWrites();
    const cfg=REFERENCE[kindOf(kind)],target=idOf(id);
    if(!cfg.removable)throw new BadRequestException();
    return this.write.transaction(async c=>{
      const r=await c.query(`SELECT id FROM ${cfg.table} WHERE id=? FOR UPDATE`,[target]) as Row[];
      if(!r.length)throw new NotFoundException();
      try {await c.execute(`DELETE FROM ${cfg.table} WHERE id=?`,[target]);}
      catch {throw new ConflictException('El registro tiene dependencias');}
      return {ok:true};
    });
  }
}
@Controller('api/system-admin/reference')
@UseGuards(SessionGuard,PermissionGuard)
@RequirePermission('systemAdmin.read')
export class ReferenceDataController {
  constructor(private readonly service:ReferenceDataService){}
  @Get(':kind') list(@Param('kind') kind:string){return this.service.list(kind);}
  @Post(':kind') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.create')
  create(@Param('kind') kind:string,@Body() body:unknown){return this.service.save(kind,undefined,body);}
  @Put(':kind/:id') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.update')
  update(@Param('kind') kind:string,@Param('id') id:string,@Body() body:unknown){return this.service.save(kind,id,body);}
  @Patch(':kind/:id/status') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.update')
  toggle(@Param('kind') kind:string,@Param('id') id:string){return this.service.toggle(kind,id);}
  @Delete(':kind/:id') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.delete')
  remove(@Param('kind') kind:string,@Param('id') id:string){return this.service.remove(kind,id);}
}
