import { Injectable, ServiceUnavailableException, BadRequestException, NotFoundException } from '@nestjs/common'
import { constants } from 'node:fs'
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { validateImage, type CatalogUpload, type ImageFormat } from '../catalog/image-validation.js'

export const SYSTEM_MEDIA_FOLDERS = ['banner', 'coupon', 'template', 'settings', 'payment'] as const
export type SystemMediaFolder = typeof SYSTEM_MEDIA_FOLDERS[number]
export type SystemMediaFile = { buffer: Buffer; contentType: 'image/jpeg' | 'image/png' | 'image/gif' }
const referencePattern = /^system\/(banner|coupon|template|settings|payment)\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(jpg|png|gif)$/
const maxBytes = 2 * 1024 * 1024
const contentTypes = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif' } as const

function parseReference(reference: unknown): { folder: SystemMediaFolder; format: ImageFormat; name: string } {
  const match = typeof reference === 'string' ? referencePattern.exec(reference) : null
  if (!match) throw new BadRequestException('Referencia de imagen inválida')
  return { folder: match[1] as SystemMediaFolder, format: match[3] as ImageFormat, name: match[2] + '.' + match[3] }
}

@Injectable()
export class SystemMediaService {
  // Each component is checked without following links, including the configured root.
  private async directory(folder: SystemMediaFolder): Promise<string> {
    if (!SYSTEM_MEDIA_FOLDERS.includes(folder)) throw new BadRequestException('Carpeta inválida')
    const configured = process.env.CATALOG_STORAGE_DIR
    if (!configured || !path.isAbsolute(configured)) throw new ServiceUnavailableException('Almacenamiento no configurado')
    const root = path.resolve(configured)
    const parsed = path.parse(root)
    let current = parsed.root
    try {
      for (const segment of path.relative(parsed.root, root).split(path.sep).filter(Boolean)) {
        current = path.join(current, segment)
        const stat = await lstat(current)
        if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error()
      }
      for (const segment of ['system', folder]) {
        current = path.join(current, segment)
        try { await mkdir(current, { mode: 0o700 }) }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
        const stat = await lstat(current)
        if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error()
      }
      const resolvedRoot = await realpath(root)
      const resolved = await realpath(current)
      const relative = path.relative(resolvedRoot, resolved)
      if (!relative || relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) throw new Error()
      return resolved
    } catch {
      throw new ServiceUnavailableException('Almacenamiento no disponible')
    }
  }

  async save(folder: SystemMediaFolder, file: CatalogUpload): Promise<string> {
    const format = validateImage(file)
    const dir = await this.directory(folder)
    const name = randomUUID() + '.' + format
    const reference = 'system/' + folder + '/' + name
    const target = path.join(dir, name)
    let created = false
    try {
      const handle = await open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600)
      created = true
      try { await handle.writeFile(file.buffer) } finally { await handle.close() }
      return reference
    } catch {
      if (created) await this.removeCreated(reference).catch(() => undefined)
      throw new ServiceUnavailableException('No se pudo guardar la imagen')
    }
  }

  async read(reference: string): Promise<SystemMediaFile> {
    const { folder, format, name } = parseReference(reference)
    const dir = await this.directory(folder)
    try {
      const target = path.join(dir, name)
      const before = await lstat(target)
      if (!before.isFile() || before.isSymbolicLink()) throw new Error()
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
      try {
        const stat = await handle.stat()
        if (!stat.isFile() || stat.dev !== before.dev || stat.ino !== before.ino || stat.size < 1 || stat.size > maxBytes) throw new Error()
        const bytes = Buffer.alloc(stat.size + 1)
        let offset = 0
        while (offset < bytes.length) {
          const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
          if (!bytesRead) break
          offset += bytesRead
        }
        const buffer = bytes.subarray(0, offset)
        if (buffer.length !== stat.size || validateImage({ originalname: name, size: buffer.length, buffer }) !== format) throw new Error()
        return { buffer, contentType: contentTypes[format] }
      } finally { await handle.close() }
    } catch {
      throw new NotFoundException('Imagen no disponible')
    }
  }

  async removeCreated(reference: string): Promise<void> {
    const { folder, name } = parseReference(reference)
    const dir = await this.directory(folder)
    try {
      const target = path.join(dir, name)
      const stat = await lstat(target)
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error()
      await unlink(target)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      throw new ServiceUnavailableException('No se pudo eliminar la imagen')
    }
  }
}
