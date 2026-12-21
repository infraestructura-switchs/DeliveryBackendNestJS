import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { resolvePhpActor } from '../system-admin/admin-identity.js';
import { PQR_CASES, PQR_COUNT, PQR_MESSAGES, PQR_SCHEMA, PQR_TYPES } from './pqr.queries.js';
import { PQR_ADMIN_ACTIONS, PQR_STATUSES, pqrTransition } from './pqr-policy.js';
import { PQR_REFERENCE } from './pqr-reference.js';

type Row = Record<string, unknown>;
const idOf = (value: unknown) => {
  const s = String(value ?? '');
  if (!/^[1-9]\d{0,8}$/.test(s)) throw new BadRequestException('Identificador inválido');
  return Number(s);
};
const clean = (v: unknown, max: number) => Array.from(String(v ?? '').replace(/<[^>]*>/g,'').trim()).slice(0,max).join('');
const object = (v: unknown, keys: string[]) => {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some(k=>!keys.includes(k))) throw new BadRequestException('Datos inválidos');
  return v as Row;
};

@Injectable()
export class PqrService {
  constructor(private readonly read: ReadDatabase, private readonly write: RateWriteDatabase) {}
  private async available() {
    const tables = await this.read.select(PQR_SCHEMA);
    if (tables.length !== 3) throw new ServiceUnavailableException('PQR aún no está disponible en este entorno');
  }
  async types() { await this.available(); return this.read.select<Row>(PQR_TYPES); }
  async count() {
    await this.available();
    const rows=await this.read.select<{total:unknown}>(PQR_COUNT);
    return {count:Number(rows[0]?.total??0)};
  }
  async cases(status?: string, type?: string, overdue?: string, order?: string) {
    await this.available();
    if (status && !PQR_STATUSES.includes(status as typeof PQR_STATUSES[number])) throw new BadRequestException('Estado inválido');
    const typeId = type ? idOf(type) : null;
    const orderId = order ? idOf(order) : null;
    return this.read.select<Row>(PQR_CASES,[status || null,status || null,typeId,typeId,overdue==='1'?1:0,null,null,orderId,orderId]);
  }
  async detail(id: string) {
    await this.available();
    const n=idOf(id);
    const rows=await this.read.select<Row>(PQR_CASES,[null,null,null,null,0,n,n,null,null]);
    if (!rows.length) throw new NotFoundException('Caso no encontrado');
    return {case:rows[0],messages:await this.read.select<Row>(PQR_MESSAGES,[n])};
  }
  async action(id: string, actor: number, input: unknown) {
    const n=idOf(id), data=object(input,['action','body']);
    const action=String(data.action ?? ''), body=clean(data.body,4000);
    if (!PQR_ADMIN_ACTIONS.includes(action as typeof PQR_ADMIN_ACTIONS[number])) throw new BadRequestException('Acción inválida');
    return this.write.transaction(async c=>{
      const phpActor=await resolvePhpActor(c,actor);
      const rows=await c.query('SELECT c.status,c.assigned_admin_id,c.resolution_summary,o.rid FROM pqr_cases c LEFT JOIN orders o ON o.id=c.order_id WHERE c.id=? FOR UPDATE',[n]) as Row[];
      if (!rows.length) throw new NotFoundException('Caso no encontrado');
      const row=rows[0]!, transition=pqrTransition(String(row.status),action,Number(row.rid)>0,!!body);
      if (!transition.ok) throw new BadRequestException(transition.error);
      const meta=PQR_REFERENCE.messageMetadata[action as keyof typeof PQR_REFERENCE.messageMetadata];
      const message=action==='take'||action==='close' ? PQR_REFERENCE.systemMessages[action] : body;
      const assigned=action==='note'?Number(row.assigned_admin_id ?? 0):phpActor.id;
      const summary=action==='resolve'?message:String(row.resolution_summary ?? '');
      await c.query("UPDATE pqr_cases SET status=?,assigned_admin_id=?,resolution_summary=?,updated_at=NOW(),closed_at=CASE WHEN ?='cerrada' THEN NOW() ELSE closed_at END WHERE id=?",
        [transition.next,assigned,summary,transition.next,n]);
      await c.query('INSERT INTO pqr_messages (case_id,author_type,author_id,visibility,body,created_at) VALUES (?,?,?,?,?,NOW())',
        [n,meta.author_type,phpActor.id,meta.visibility,message]);
      return {id:n,status:transition.next};
    });
  }
  async saveType(id: string | undefined, input: unknown) {
    const data=object(input,['code','title_en','title_es','is_enabled','sort_order']);
    const code=String(data.code ?? '').trim().toLowerCase().replace(/[^a-z0-9_]+/g,'_').replace(/^_+|_+$/g,'').slice(0,64);
    const en=String(data.title_en ?? '').trim(), es=String(data.title_es ?? '').trim();
    const sort=Number(data.sort_order ?? 0), enabled=String(data.is_enabled ?? 1)==='1'?1:0;
    if (!code || !en || !es || en.length>191 || es.length>191 || !Number.isSafeInteger(sort) || Math.abs(sort)>2147483647) throw new BadRequestException('Completa los campos requeridos');
    const n=id ? idOf(id) : null;
    return this.write.transaction(async c=>{
      if (n && !(await c.query('SELECT id FROM pqr_types WHERE id=? FOR UPDATE',[n]) as Row[]).length) throw new NotFoundException('Tipo no encontrado');
      const dup=await c.query('SELECT id FROM pqr_types WHERE code=? AND (? IS NULL OR id<>?) FOR UPDATE',[code,n,n]) as Row[];
      if (dup.length) throw new ConflictException('El código ya existe');
      if (n) await c.query('UPDATE pqr_types SET code=?,title_en=?,title_es=?,is_enabled=?,sort_order=?,updated_at=NOW() WHERE id=?',[code,en,es,enabled,sort,n]);
      else await c.query('INSERT INTO pqr_types (code,title_en,title_es,is_enabled,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,NOW(),NOW())',[code,en,es,enabled,sort]);
      return {ok:true};
    });
  }
  async toggleType(id: string) {
    const n=idOf(id);
    return this.write.transaction(async c=>{
      const rows=await c.query('SELECT is_enabled FROM pqr_types WHERE id=? FOR UPDATE',[n]) as Row[];
      if (!rows.length) throw new NotFoundException('Tipo no encontrado');
      await c.query('UPDATE pqr_types SET is_enabled=?,updated_at=NOW() WHERE id=?',[Number(rows[0]!.is_enabled)===1?0:1,n]);
      return {ok:true};
    });
  }
}
