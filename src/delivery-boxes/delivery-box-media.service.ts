import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { validateImage, type CatalogUpload, type ImageFormat } from '../catalog/image-validation.js';
import {BOX_TYPE_IMAGE_LIMIT,validateBoxTypeImage} from './box-type-image.js';

const referencePattern = /^(cat|uploads\/delivery_box)\/([A-Za-z0-9_-][A-Za-z0-9_.-]{0,180})\.(jpe?g|png|gif|webp)$/i;
const contentTypes = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp:'image/webp' } as const;
const managedType=/^uploads\/delivery_box\/type-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;
export const isManagedBoxTypeImage=(ref:unknown):ref is string=>typeof ref==='string'&&managedType.test(ref);

export function safeDeliveryBoxImageReference(value: unknown): string {
  if (typeof value !== 'string' || value.includes('..') || !referencePattern.test(value)) {
    throw new NotFoundException('Imagen no disponible');
  }
  return value;
}

@Injectable()
export class DeliveryBoxMediaService {
  private readonly root = path.resolve(process.env.CATALOG_STORAGE_DIR || 'catalog-storage');

  private async directory(reference: string): Promise<string> {
    const safe = safeDeliveryBoxImageReference(reference);
    const [folder, nested] = safe.split('/');
    const segments = folder === 'cat' ? ['cat'] : ['uploads', 'delivery_box'];
    if (folder === 'uploads' && nested !== 'delivery_box') {
      throw new NotFoundException('Imagen no disponible');
    }
    try {
      const parsedRoot = path.parse(this.root);
      let current = parsedRoot.root;
      for (const segment of path.relative(parsedRoot.root, this.root).split(path.sep).filter(Boolean)) {
        current = path.join(current, segment);
        try { await mkdir(current, { mode: 0o700 }); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
        const stat = await lstat(current);
        if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error();
      }
      const resolvedRoot = await realpath(this.root);
      current = resolvedRoot;
      for (const segment of segments) {
        current = path.join(current, segment);
        try { await mkdir(current, { mode: 0o700 }); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
        const stat = await lstat(current);
        if (!stat.isDirectory() || stat.isSymbolicLink() || await realpath(current) !== current) throw new Error();
      }
      const resolved = await realpath(current);
      const relative = path.relative(resolvedRoot, resolved);
      if (!relative || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error();
      return current;
    } catch {
      throw new ServiceUnavailableException('Almacenamiento de cajas no disponible');
    }
  }

  async save(file: CatalogUpload, isUpdate: boolean): Promise<string> {
    const format: ImageFormat = validateImage(file);
    const suffix = format === 'jpg' ? 'jpg' : format;
    const reference = (isUpdate ? 'uploads/delivery_box/' : 'cat/') + randomUUID() + '.' + suffix;
    return this.write(reference,file);
  }
  async saveType(file:CatalogUpload):Promise<string> {
    const format=validateBoxTypeImage(file);
    return this.write('uploads/delivery_box/type-'+randomUUID()+'.'+format,file);
  }
  async removeTypeImage(reference:string):Promise<void> {
    if(!isManagedBoxTypeImage(reference))return;
    await this.removeCreated(reference);
  }
  private async write(reference:string,file:CatalogUpload):Promise<string> {
    const dir = await this.directory(reference);
    const target = path.join(dir, path.basename(reference));
    let created = false;
    try {
      const handle = await open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
      created = true;
      try { await handle.writeFile(file.buffer); } finally { await handle.close(); }
      return reference;
    } catch {
      if (created) await this.removeCreated(reference).catch(() => undefined);
      throw new ServiceUnavailableException('No se pudo guardar la imagen de caja');
    }
  }

  async read(reference: string) {
    const safe = safeDeliveryBoxImageReference(reference);
    const dir = await this.directory(safe);
    const file = path.join(dir, path.basename(safe));
    try {
      const before = await lstat(file);
      const isType=isManagedBoxTypeImage(safe);
      if (!before.isFile() || before.isSymbolicLink() || before.size < 1 || before.size > (isType?BOX_TYPE_IMAGE_LIMIT:2 * 1024 * 1024)) throw new Error();
      const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const after = await handle.stat();
        if (!after.isFile() || after.dev !== before.dev || after.ino !== before.ino || after.size !== before.size) throw new Error();
        const bytes = Buffer.alloc(after.size + 1);
        let offset = 0;
        while (offset < bytes.length) {
          const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
          if (!bytesRead) break;
          offset += bytesRead;
        }
        const buffer = bytes.subarray(0, offset);
        if (buffer.length !== after.size) throw new Error();
        const upload={ originalname: path.basename(safe), size: buffer.length, buffer };
        const format = isType?validateBoxTypeImage(upload):validateImage(upload);
        const ext = path.extname(safe).slice(1).toLowerCase() as keyof typeof contentTypes;
        if ((ext === 'jpeg' ? 'jpg' : ext) !== format) throw new Error();
        return { buffer, contentType: contentTypes[ext] };
      } finally { await handle.close(); }
    } catch {
      throw new NotFoundException('Imagen no disponible');
    }
  }

  async removeCreated(reference: string): Promise<void> {
    const safe = safeDeliveryBoxImageReference(reference);
    const dir = await this.directory(safe);
    try {
      const target = path.join(dir, path.basename(safe));
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error();
      await unlink(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw new ServiceUnavailableException('No se pudo retirar la imagen de caja');
    }
  }
}
