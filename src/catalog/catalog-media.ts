import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, lstat, realpath, readFile, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { type CatalogUpload, validateImage } from './image-validation.js';

export function safeReference(value:unknown):string {
  if(typeof value!=='string'||! /^(cat|product)\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,180}\.(?:jpe?g|png|gif)$/i.test(value)||value.includes('..'))
    throw new NotFoundException('Imagen no disponible');
  return value;
}
@Injectable()
export class CatalogMedia {
  private readonly root=path.resolve(process.env.CATALOG_STORAGE_DIR || 'catalog-storage');
  private async directory(folder:'cat'|'product') {
    await mkdir(this.root,{recursive:true,mode:0o700});
    const root=await realpath(this.root), dir=path.join(root,folder);
    await mkdir(dir,{recursive:true,mode:0o700});
    const st=await lstat(dir);
    if(!st.isDirectory()||st.isSymbolicLink()||await realpath(dir)!==dir) throw new ServiceUnavailableException();
    return dir;
  }
  async save(file:CatalogUpload,folder:'cat'|'product',thumbnail:boolean) {
    const ext=validateImage(file), name=(thumbnail?'thump_':'')+randomUUID()+'.'+ext;
    const dir=await this.directory(folder);
    await writeFile(path.join(dir,name),file.buffer,{flag:'wx',mode:0o600});
    return folder+'/'+name;
  }
  async removeCreated(ref:string) {
    const [folder,name]=safeReference(ref).split('/');
    const dir=await this.directory(folder as 'cat'|'product');
    await unlink(path.join(dir,name!)).catch(()=>undefined);
  }
  async read(ref:string) {
    const [folder,name]=safeReference(ref).split('/');
    try {
      const dir=await this.directory(folder as 'cat'|'product'), file=path.join(dir,name!);
      const st=await lstat(file);
      if(!st.isFile()||st.isSymbolicLink()||st.size>2*1024*1024) throw new Error();
      const bytes=await readFile(file);
      const ext=name!.split('.').pop()!.toLowerCase();
      return {bytes,mime:ext==='png'?'image/png':ext==='gif'?'image/gif':'image/jpeg'};
    } catch {throw new NotFoundException('Imagen no disponible');}
  }
}
