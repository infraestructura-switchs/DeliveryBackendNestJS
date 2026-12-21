import { TransactionOutcomeUnknown } from '../database/rate-write-database.js';
import { SystemMediaService } from '../system-media/system-media.service.js';
import { systemImageUrl } from '../system-media/system-media.controller.js';
import type { CatalogUpload } from '../catalog/image-validation.js';
import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { isIsolatedManualLab } from '../config/isolated-manual-lab.js'
import { ReadDatabase } from '../database/read-database.js'
import { RateWriteDatabase } from '../database/rate-write-database.js'
import { SYSTEM_TEMPLATES_LIST } from './system-templates.queries.js'

export type SystemTemplate = { id: number; title: string; message: string; url: string }

@Injectable()
export class SystemTemplatesService {
  constructor(private readonly read: ReadDatabase, private readonly write: RateWriteDatabase,private readonly media:SystemMediaService) {}
  async list() { return (await this.read.select<SystemTemplate>(SYSTEM_TEMPLATES_LIST)).map(r=>({...r,id:Number(r.id),url:r.url==='no_url'?'no_url':'archivo registrado',imageUrl:systemImageUrl(r.url)})) }

  async simulateSend(id:number){
    if(!isIsolatedManualLab())throw new ServiceUnavailableException('Simulación disponible únicamente en el laboratorio sintético');
    return this.write.transaction(async c=>{
      const rows=await c.query('SELECT title,message,url FROM template WHERE id=? FOR UPDATE',[id]) as SystemTemplate[];
      const row=rows[0];if(!row)throw new NotFoundException();
      // PHP registra el mensaje y la imagen en noti después de invocar el proveedor.
      // El laboratorio no dispone de transporte externo.
      await c.execute('INSERT INTO noti (msg,date,title,img) VALUES (?,NOW(),?,?)',[row.message,row.title,row.url||'no_url']);
      return {mode:'simulated',ok:true};
    });
  }

  async create(title:string,message:string,file?:CatalogUpload) {
    const ref=file?await this.media.save('template',file):'no_url';
    try{return await this.write.transaction(async c=>{
      const result=await c.query('INSERT INTO template (message, url, title) VALUES (?, ?, ?)',[message,ref,title]);
      return {id:Number(result.insertId)};
    });}catch(e){if(file&&!(e instanceof TransactionOutcomeUnknown))await this.media.removeCreated(ref).catch(()=>undefined);throw e;}
  }
  async update(id:number,title:string,message:string,file?:CatalogUpload){
    const ref=file?await this.media.save('template',file):undefined;
    try{await this.write.transaction(async c=>{
      const rows=await c.query('SELECT id FROM template WHERE id=? FOR UPDATE',[id]);
      if(!rows.length)throw new NotFoundException();
      if(ref)await c.query('UPDATE template SET title=?,message=?,url=? WHERE id=?',[title,message,ref,id]);
      else await c.query('UPDATE template SET title=?,message=? WHERE id=?',[title,message,id]);
    });}catch(e){if(ref&&!(e instanceof TransactionOutcomeUnknown))await this.media.removeCreated(ref).catch(()=>undefined);throw e;}
  }
  remove(id: number) {
    return this.write.transaction(async c => {
      const result = await c.query('DELETE FROM template WHERE id = ?', [id])
      if (!result.affectedRows) throw new NotFoundException()
    })
  }
}
