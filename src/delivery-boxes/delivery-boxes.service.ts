import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { PoolConnection } from 'mariadb';
import { TransactionOutcomeUnknown } from '../database/rate-write-database.js';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import type { CatalogUpload } from '../catalog/image-validation.js';
import { DeliveryBoxMediaService, isManagedBoxTypeImage, safeDeliveryBoxImageReference } from './delivery-box-media.service.js';
import {isIsolatedManualLab} from '../config/isolated-manual-lab.js';
import { DELIVERY_BOX_QUERIES as Q } from './delivery-boxes.queries.js';

type Row = Record<string, unknown>;
const invalid = (): never => { throw new BadRequestException('Datos inválidos'); };
const idValue = (value: unknown) => {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^\d+$/.test(String(value))) return invalid();
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return invalid();
  return id;
};

export function boxTypeName(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  const body = value as Row;
  if (Object.keys(body).some(key => key !== 'name') || typeof body.name !== 'string' || body.name.length === 0 || body.name.length > 500) return invalid();
  return body.name;
}
export function boxTypeInput(value:unknown) {
  if(!value||typeof value!=='object'||Array.isArray(value))return invalid();
  const b=value as Row;
  if(Object.keys(b).some(k=>!['name','status','removeImage'].includes(k))||typeof b.name!=='string'||
    !b.name.trim()||b.name.trim().length>500||!['Activo','Inactivo'].includes(String(b.status??'Activo'))||
    (b.removeImage!==undefined&&typeof b.removeImage!=='boolean'))return invalid();
  return {name:b.name.trim(),status:String(b.status??'Activo'),removeImage:b.removeImage===true};
}
function requireTypeWrites() {
  const e=process.env;
  if(!isIsolatedManualLab(e)&&!(e.NODE_ENV==='test'&&e.DB_HOST==='127.0.0.1'&&e.DB_NAME==='delivery_test'&&
    e.DB_PORT==='3337'&&e.DB_USER&&e.DB_WRITE_USER&&e.DB_USER!==e.DB_WRITE_USER&&e.DB_WRITE_PASSWORD_FILE))
    throw new ServiceUnavailableException('Guardado no disponible en este entorno');
}

export function deliveryBoxValues(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  const body = value as Row;
  if (Object.keys(body).some(key => !['length', 'height', 'cold_load', 'delivery_box_type'].includes(key))) return invalid();
  const integer = (field: unknown) => {
    if ((typeof field !== 'string' && typeof field !== 'number') || !/^-?\d+$/.test(String(field))) return invalid();
    const parsed = Number(field);
    if (!Number.isSafeInteger(parsed) || parsed < -2147483648 || parsed > 2147483647) return invalid();
    return parsed;
  };
  const coldLoad = body.cold_load ?? 'No';
  if (coldLoad !== 'Sí' && coldLoad !== 'No') return invalid();
  return [integer(body.length), integer(body.height), coldLoad, idValue(body.delivery_box_type)] as const;
}

@Injectable()
export class DeliveryBoxesService {
  constructor(private readonly read: ReadDatabase, private readonly writer: RateWriteDatabase, private readonly media: DeliveryBoxMediaService) {}

  async types() {
    const [column]=await this.read.select<Row>(Q.typeImageColumn);
    const rows=await this.read.select<Row>(Number(column?.n)?Q.types:Q.typesLegacy);
    return rows.map(row=>({...row,imageUrl:isManagedBoxTypeImage(row.image_path)?
      '/api/delivery-boxes/types/image?ref='+encodeURIComponent(row.image_path):null,image_path:undefined}));
  }
  typeImage(reference:unknown) {
    if(!isManagedBoxTypeImage(reference))throw new NotFoundException('Imagen no disponible');
    return this.media.read(reference);
  }
  async typeOptions() { return this.read.select<Row>(Q.typeOptions); }
  async boxes() {
    return (await this.read.select<Row>(Q.boxes)).map(row => ({
      ...row,
      imageUrl: typeof row.catimg === 'string' && row.catimg ? this.imageUrl(row.catimg) : null,
    }));
  }

  imageUrl(reference: unknown) {
    try { return '/api/delivery-boxes/image?ref=' + encodeURIComponent(safeDeliveryBoxImageReference(reference)); }
    catch { return null; }
  }
  image(reference: string) { return this.media.read(safeDeliveryBoxImageReference(reference)); }

  private fail(error: unknown): never {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException('No se pudo completar la operación');
  }
  private async activeType(connection: PoolConnection, id: number) {
    const rows = await connection.execute("SELECT delivery_box_type_id FROM delivery_box_type WHERE delivery_box_type_id=? AND status='Activo' FOR UPDATE", [id]) as Row[];
    if (!rows.length) throw new BadRequestException('Tipo de caja no disponible');
  }

  private async retireTypeImage(reference:unknown) {
    if(!isManagedBoxTypeImage(reference))return;
    // Never remove a file still referenced by another record. Failed cleanup leaves a safe orphan.
    try {
      await this.writer.transaction(async c=>{
        const rows=await c.execute('SELECT COUNT(*) n FROM delivery_box_type WHERE image_path=?',[reference]) as Row[];
        const boxes=await c.execute('SELECT COUNT(*) n FROM delivery_box WHERE catimg=?',[reference]) as Row[];
        if(!Number(rows[0]?.n)&&!Number(boxes[0]?.n))await this.media.removeTypeImage(reference);
      });
    } catch { /* Retain the file for local reconciliation. */ }
  }
  async createType(value: unknown,file?:CatalogUpload) {
    requireTypeWrites();
    const {name,status,removeImage}=boxTypeInput(value);
    if(removeImage)return invalid();
    const reference=file?await this.media.saveType(file):null;
    try {
      await this.writer.transaction(async connection => {
        await connection.execute('INSERT INTO delivery_box_type(name,status,image_path,created_at,updated_at) VALUES (?,?,?,NOW(),NOW())', [name,status,reference]);
      });
      return { ok: true };
    } catch (error) {
      if(reference&&!(error instanceof TransactionOutcomeUnknown))await this.media.removeTypeImage(reference).catch(()=>undefined);
      return this.fail(error);
    }
  }

  async updateType(id: number, value: unknown,file?:CatalogUpload) {
    requireTypeWrites();
    const {name,status,removeImage}=boxTypeInput(value);
    if(file&&removeImage)return invalid();
    const reference=file?await this.media.saveType(file):undefined;
    let previous:unknown;
    try {
      await this.writer.transaction(async connection => {
        const rows = await connection.execute('SELECT delivery_box_type_id,image_path FROM delivery_box_type WHERE delivery_box_type_id=? FOR UPDATE', [id]) as Row[];
        if (!rows.length) throw new NotFoundException();
        previous=rows[0]!.image_path;
        await connection.execute('UPDATE delivery_box_type SET name=?,status=?,image_path=?,updated_at=NOW() WHERE delivery_box_type_id=?',
          [name,status,reference??(removeImage?null:previous),id]);
      });
      if(reference||removeImage)await this.retireTypeImage(previous);
      return { ok: true };
    } catch (error) {
      if(reference&&!(error instanceof TransactionOutcomeUnknown))await this.media.removeTypeImage(reference).catch(()=>undefined);
      return this.fail(error);
    }
  }

  async removeType(id: number) {
    requireTypeWrites();
    let previous:unknown;
    try {
      await this.writer.transaction(async connection => {
        const rows=await connection.execute('SELECT delivery_box_type_id,image_path FROM delivery_box_type WHERE delivery_box_type_id=? FOR UPDATE',[id]) as Row[];
        if(!rows.length)throw new NotFoundException();
        previous=rows[0]!.image_path;
        const result = await connection.execute('DELETE FROM delivery_box_type WHERE delivery_box_type_id=?', [id]) as { affectedRows?: number };
        if (!result.affectedRows) throw new NotFoundException();
      });
      await this.retireTypeImage(previous);
      return { ok: true };
    } catch (error) { return this.fail(error); }
  }

  async saveBox(value: unknown, file?: CatalogUpload, id?: number) {
    const [length, height, coldLoad, typeId] = deliveryBoxValues(value);
    if (!id && !file) throw new BadRequestException('Imagen requerida');
    const reference = file ? await this.media.save(file, id !== undefined) : undefined;
    try {
      await this.writer.transaction(async connection => {
        await this.activeType(connection, typeId);
        if (id !== undefined) {
          const existing = await connection.execute('SELECT delivery_box_id FROM delivery_box WHERE delivery_box_id=? FOR UPDATE', [id]) as Row[];
          if (!existing.length) throw new NotFoundException();
          if (reference) {
            await connection.execute("UPDATE delivery_box SET length=?,height=?,cold_load=?,delivery_box_type=?,status='Activo',catimg=?,updated_at=NOW() WHERE delivery_box_id=?",
              [length, height, coldLoad, typeId, reference, id]);
          } else {
            await connection.execute("UPDATE delivery_box SET length=?,height=?,cold_load=?,delivery_box_type=?,status='Activo',updated_at=NOW() WHERE delivery_box_id=?",
              [length, height, coldLoad, typeId, id]);
          }
        } else {
          await connection.execute("INSERT INTO delivery_box(length,height,cold_load,delivery_box_type,status,catimg,created_at,updated_at) VALUES (?,?,?,?,'Activo',?,NOW(),NOW())",
            [length, height, coldLoad, typeId, reference]);
        }
      });
      return { ok: true };
    } catch (error) {
      if (reference && !(error instanceof TransactionOutcomeUnknown)) await this.media.removeCreated(reference).catch(() => undefined);
      return this.fail(error);
    }
  }

  async removeBox(id: number) {
    try {
      await this.writer.transaction(async connection => {
        const rows = await connection.execute('SELECT delivery_box_id FROM delivery_box WHERE delivery_box_id=? FOR UPDATE', [id]) as Row[];
        if (!rows.length) throw new NotFoundException();
        const result = await connection.execute("UPDATE delivery_box SET status='Inactivo' WHERE delivery_box_id=?", [id]) as { affectedRows?: number };
        if (!result.affectedRows) throw new ConflictException();
      });
      return { ok: true };
    } catch (error) { return this.fail(error); }
  }
}
