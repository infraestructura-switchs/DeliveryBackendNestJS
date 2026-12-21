import { UploadedFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { SystemMediaService } from '../system-media/system-media.service.js';
import { ReadDatabase } from '../database/read-database.js';
import { SystemMediaModule } from '../system-media/system-media.module.js';
import { imageUpload,settingsUpload,uploadPayload } from '../system-upload.js';
import type { CatalogUpload } from '../catalog/image-validation.js';
import { Body, Controller, Get, Module, NotFoundException, Param, Put, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { CsrfGuard,PermissionGuard,RequirePermission,SessionGuard } from '../auth/auth.guard.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { SystemSettingsService } from './settings.service.js';
import { SETTINGS_QUERIES } from './settings.queries.js';
@Controller('api/system-settings') @UseGuards(SessionGuard,PermissionGuard)
class SettingsController{
  constructor(private readonly service:SystemSettingsService){}
  @Get() @RequirePermission('settings.read') async settings(@Res() response:Response){
    return response.json(await this.service.settings());
  }
  @Get('currencies') @RequirePermission('settings.read') currencies(){return this.service.currencies();}
  @Get('cities') @RequirePermission('settings.read') cities(){return this.service.cities();}
  @Put() @UseInterceptors(settingsUpload) @UseGuards(CsrfGuard) @RequirePermission('settings.update') update(@Req() req:AuthenticatedRequest,@Body() body:unknown,@UploadedFiles() files:Record<string,CatalogUpload[]|undefined>){return this.service.updateSettings(uploadPayload(body),files,req.principal.id);}
  @Get('payments') @RequirePermission('payments.read') payments(){return this.service.payments();}
  @Put('payments/:id') @UseInterceptors(imageUpload) @UseGuards(CsrfGuard) @RequirePermission('payments.update')
  payment(@Param('id') id:string,@Body() body:unknown,@UploadedFile() file?:CatalogUpload){return this.service.updatePayment(positiveId(id),uploadPayload(body),file);}
}
// Only the configured public favicon is exposed without a session.
@Controller('api/branding')
class BrandingController {
  constructor(private readonly db: ReadDatabase, private readonly media: SystemMediaService) {}
  @Get('favicon') async favicon(@Res() response: Response) {
    const [row] = await this.db.select<{favicon:unknown}>(SETTINGS_QUERIES.brandingFavicon)
    const ref = row?.favicon
    if (typeof ref !== 'string' || !/^system\/settings\/[0-9a-f-]{36}\.(png|jpg|gif)$/.test(ref)) throw new NotFoundException()
    const {buffer,contentType} = await this.media.read(ref)
    response.setHeader('Content-Type',contentType)
    response.setHeader('Cache-Control','no-store')
    response.setHeader('X-Content-Type-Options','nosniff')
    return response.send(buffer)
  }
}
@Module({imports:[SystemMediaModule,AuthModule,DatabaseModule],controllers:[SettingsController,BrandingController],providers:[SystemSettingsService]})
export class SystemSettingsModule{}
