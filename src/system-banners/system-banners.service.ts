import { TransactionOutcomeUnknown } from '../database/rate-write-database.js';
import { SystemMediaService } from '../system-media/system-media.service.js';
import { systemImageUrl } from '../system-media/system-media.controller.js';
import type { CatalogUpload } from '../catalog/image-validation.js';
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common'
import { ReadDatabase } from '../database/read-database.js'
import { RateWriteDatabase } from '../database/rate-write-database.js'
import { SYSTEM_BANNERS_LIST, SYSTEM_BANNERS_CATEGORIES } from './system-banners.queries.js'

export type SystemBanner = { id: number; bimg: string; cid: number }
@Injectable()
export class SystemBannersService {
  constructor(private readonly read: ReadDatabase, private readonly write: RateWriteDatabase,private readonly media:SystemMediaService) {}
  async list() { return (await this.read.select<SystemBanner>(SYSTEM_BANNERS_LIST)).map(({id,cid,bimg})=>({id,cid,hasImage:!!bimg,imageUrl:systemImageUrl(bimg)})) }
  categories() { return this.read.select<{ id: number; catname: string }>(SYSTEM_BANNERS_CATEGORIES) }

  private async category(c:import('mariadb').PoolConnection,cid:number){
    const rows=await c.query('SELECT id FROM category WHERE id=? FOR UPDATE',[cid]);
    if(!rows.length)throw new BadRequestException('Categoría inválida');
  }
  async create(cid:number,file?:CatalogUpload){
    if(!file)throw new BadRequestException('Imagen requerida');
    const ref=await this.media.save('banner',file);
    try{return await this.write.transaction(async c=>{
      await this.category(c,cid);await c.query('INSERT INTO banner(bimg,cid) VALUES (?,?)',[ref,cid]);return {ok:true};
    });}catch(e){if(!(e instanceof TransactionOutcomeUnknown))await this.media.removeCreated(ref).catch(()=>undefined);throw e;}
  }
  async update(id:number,cid:number,file?:CatalogUpload) {
    const ref=file?await this.media.save('banner',file):undefined;
    try{await this.write.transaction(async c=>{
      const rows=await c.query('SELECT id FROM banner WHERE id=? FOR UPDATE',[id]);
      if(!rows.length)throw new NotFoundException();
      await this.category(c,cid);
      if(ref)await c.query('UPDATE banner SET cid=?,bimg=? WHERE id=?',[cid,ref,id]);
      else await c.query('UPDATE banner SET cid=? WHERE id=?',[cid,id]);
    });}catch(e){if(ref&&!(e instanceof TransactionOutcomeUnknown))await this.media.removeCreated(ref).catch(()=>undefined);throw e;}
  }

  remove(id: number) {
    return this.write.transaction(async c => {
      const result = await c.query('DELETE FROM banner WHERE id = ?', [id])
      if (!result.affectedRows) throw new NotFoundException()
    })
  }
}
