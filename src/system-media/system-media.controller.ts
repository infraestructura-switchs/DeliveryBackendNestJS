import { Controller, Get, Param, Res, Req, UseGuards, ForbiddenException } from '@nestjs/common';
import type { Response } from 'express';
import { AccessPolicy } from '../auth/access-policy.js';
import { SessionGuard } from '../auth/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { SystemMediaService, SYSTEM_MEDIA_FOLDERS, type SystemMediaFolder } from './system-media.service.js';
const permissions:Record<SystemMediaFolder,string>={banner:'banners.read',coupon:'systemCoupons.read',template:'templates.read',settings:'settings.read',payment:'payments.read'};
export function systemImageUrl(ref:unknown):string|null{
  if(typeof ref!=='string'||!/^system\/(banner|coupon|template|settings|payment)\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|gif)$/.test(ref))return null;
  return '/api/system-media/'+ref.slice(7);
}
@Controller('api/system-media') @UseGuards(SessionGuard)
export class SystemMediaController{
  constructor(private readonly media:SystemMediaService,private readonly policy:AccessPolicy){}
  @Get(':folder/:file')
  async image(@Param('folder') folder:string,@Param('file') file:string,@Req() req:AuthenticatedRequest,@Res() res:Response){
    if(!SYSTEM_MEDIA_FOLDERS.includes(folder as SystemMediaFolder)||!this.policy.allows(req.principal,permissions[folder as SystemMediaFolder]))
      throw new ForbiddenException();
    const {buffer,contentType}=await this.media.read('system/'+folder+'/'+file);
    res.setHeader('Content-Type',contentType);res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.send(buffer);
  }
}
