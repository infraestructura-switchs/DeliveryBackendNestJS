import { UploadedFile, UseInterceptors } from '@nestjs/common';
import { imageUpload, uploadPayload } from '../system-upload.js';
import type { CatalogUpload } from '../catalog/image-validation.js';
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, UseGuards, BadRequestException } from '@nestjs/common'
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger'
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js'
import { SystemTemplatesService } from './system-templates.service.js'

function templateValues(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException();
  const b=value as Record<string,unknown>;
  if(Object.keys(b).some(k=>!['title','message'].includes(k))||typeof b.title!=='string'||b.title.length>255
    ||typeof b.message!=='string'||!b.message.trim()||b.message.length>65535)throw new BadRequestException();
  return {title:b.title,message:b.message};
}
function templateId(value: string) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new BadRequestException()
  return Number(value)
}

@ApiTags('system-templates')
@ApiCookieAuth()
@Controller('api/system-templates')
@UseGuards(SessionGuard, PermissionGuard)
export class SystemTemplatesController {
  constructor(private readonly templates: SystemTemplatesService) {}

  @Get()
  @RequirePermission('templates.read')
  list() { return this.templates.list() }

  @Post(':id/send-simulation') @UseGuards(CsrfGuard) @RequirePermission('templates.update')
  simulateSend(@Param('id') id:string){return this.templates.simulateSend(templateId(id));}

  @Put(':id') @UseInterceptors(imageUpload)
  @UseGuards(CsrfGuard)
  @RequirePermission('templates.update')
  async update(@Param('id') id: string, @Body() raw:unknown, @UploadedFile() file?:CatalogUpload) {
    const body=templateValues(uploadPayload(raw));
    await this.templates.update(templateId(id), body.title, body.message, file)
    return { ok: true }
  }

  @Post() @UseInterceptors(imageUpload)
  @UseGuards(CsrfGuard)
  @RequirePermission('templates.create')
  create(@Body() raw:unknown,@UploadedFile() file?:CatalogUpload) { const body=templateValues(uploadPayload(raw));return this.templates.create(body.title, body.message,file) }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(CsrfGuard)
  @RequirePermission('templates.delete')
  async remove(@Param('id') id: string) { await this.templates.remove(templateId(id)) }
}
