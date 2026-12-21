import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { PoolConnection } from 'mariadb';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { HOME_QUERIES } from './home-queries.js';

function invalid(): never { throw new BadRequestException('Datos inv√°lidos'); }
export function homeId(value: unknown): number {
  if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d+$/.test(String(value))) return invalid();
  const n=Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > 2147483647) return invalid();
  return n;
}
export function homeValues(value: unknown): [string,number,number,number] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  const b=value as Record<string,unknown>;
  if (Object.keys(b).some(k=>!['title','cid','sid','status'].includes(k))) return invalid();
  if (typeof b.title !== 'string' || !b.title.trim() || b.title.length > 65535 ||
      ![0,1,'0','1'].includes(b.status as number|string)) return invalid();
  return [b.title,homeId(b.cid),homeId(b.sid),Number(b.status)];
}
@Injectable()
export class SystemHomeService {
  constructor(private readonly db: ReadDatabase, private readonly writer: RateWriteDatabase) {}
  async list() {
    const rows=await this.db.select<Record<string,unknown>>(HOME_QUERIES.systemHomeList);
    return rows.map((row,i)=>({...row,serial:i+1}));
  }
  async options() {
    const [categories,subcategories]=await Promise.all([
      this.db.select<Record<string,unknown>>(HOME_QUERIES.systemHomeCategories),
      this.db.select<Record<string,unknown>>(HOME_QUERIES.systemHomeSubcategories),
    ]);
    return {categories,subcategories};
  }
  private async lock(c: PoolConnection,id: number) {
    const rows=await c.execute('SELECT id FROM home WHERE id=? FOR UPDATE',[id]) as unknown[];
    if (!rows.length) throw new NotFoundException('Registro no encontrado');
  }
  private async write(fn: (c:PoolConnection)=>Promise<void>) {
    try { await this.writer.transaction(fn); return {ok:true}; }
    catch(e) {
      if (e instanceof HttpException) throw e;
      const n=(e as {errno?:number})?.errno;
      if (n===1451) throw new ConflictException('El registro tiene dependencias');
      if (n===1452 || n===1264 || n===1366 || n===1406) throw new BadRequestException('Datos inv√°lidos');
      throw new ServiceUnavailableException('No fue posible completar la operaci√≥n');
    }
  }
  private async category(c:PoolConnection,cid:number,sid:number) {
    const rows=await c.execute('SELECT id FROM subcategory WHERE id=? AND cat_id=? FOR UPDATE',[sid,cid]) as unknown[];
    if(!rows.length)throw new BadRequestException('SubcategorÌa inv·lida');
  }
  create(body:unknown) {
    const v=homeValues(body);
    return this.write(async c=>{await this.category(c,v[1],v[2]);await c.execute('INSERT INTO home(title,cid,sid,status) VALUES (?,?,?,?)',v);});
  }
  update(id:number,body:unknown) {
    const v=homeValues(body);
    return this.write(async c=>{
      await this.lock(c,id);
      await this.category(c,v[1],v[2]);
      await c.execute('UPDATE home SET title=?,cid=?,sid=?,status=? WHERE id=?',[...v,id]);
    });
  }
  remove(id:number) {
    return this.write(async c=>{await this.lock(c,id);await c.execute('DELETE FROM home WHERE id=?',[id]);});
  }
}
