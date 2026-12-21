import { UploadedFile, UseInterceptors } from '@nestjs/common';
import { imageUpload,uploadPayload } from '../system-upload.js';
import type { CatalogUpload } from '../catalog/image-validation.js';
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common'
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger'
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js'
import { SystemBannersService } from './system-banners.service.js'

function bannerValues(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException();
  const b=value as Record<string,unknown>;
  if(Object.keys(b).some(k=>k!=='cid')||!Number.isSafeInteger(b.cid)||Number(b.cid)<1)throw new BadRequestException();
  return Number(b.cid);
}
function bannerId(value: string) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new BadRequestException()
  return Number(value)
}

@ApiTags('system-banners')
@ApiCookieAuth()
@Controller('api/system-banners')
@UseGuards(SessionGuard, PermissionGuard)
export class SystemBannersController {
  constructor(private readonly banners: SystemBannersService) {}
  @Get()
  @RequirePermission('banners.read')
  list() { return this.banners.list() }
  @Get('categories')
  @RequirePermission('banners.read')
  categories() { return this.banners.categories() }
  @Put(':id') @UseInterceptors(imageUpload)
  @UseGuards(CsrfGuard)
  @RequirePermission('banners.update')
  async update(@Param('id') id: string, @Body() body:unknown,@UploadedFile() file?:CatalogUpload) {
    await this.banners.update(bannerId(id),bannerValues(uploadPayload(body)),file)
    return { ok: true }
  }
  @Post() @UseInterceptors(imageUpload)
  @UseGuards(CsrfGuard)
  @RequirePermission('banners.create')
  create(@Body() body:unknown,@UploadedFile() file?:CatalogUpload) {
    return this.banners.create(bannerValues(uploadPayload(body)),file);
  }
  @Delete(':id')
  @HttpCode(204)
  @UseGuards(CsrfGuard)
  @RequirePermission('banners.delete')
  async remove(@Param('id') id: string) { await this.banners.remove(bannerId(id)) }
}
