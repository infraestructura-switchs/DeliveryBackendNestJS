import { UploadedFile, UseInterceptors } from '@nestjs/common';
import { imageUpload,uploadPayload } from '../system-upload.js';
import type { CatalogUpload } from '../catalog/image-validation.js';
import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { couponId, SystemCouponsService } from './coupon.service.js';

@ApiTags('Cupones') @ApiCookieAuth()
@Controller('api/system/coupons') @UseGuards(SessionGuard,PermissionGuard)
export class SystemCouponsController {
  constructor(private readonly coupons:SystemCouponsService) {}
  @Get() @RequirePermission('systemCoupons.read')
  list(){return this.coupons.list();}
  @Post() @UseInterceptors(imageUpload) @UseGuards(CsrfGuard) @RequirePermission('systemCoupons.create')
  create(@Body() body:unknown,@UploadedFile() file?:CatalogUpload){return this.coupons.create(uploadPayload(body),file);}
  @Put(':id') @UseInterceptors(imageUpload) @UseGuards(CsrfGuard) @RequirePermission('systemCoupons.update')
  update(@Param('id') id:string,@Body() body:unknown,@UploadedFile() file?:CatalogUpload){return this.coupons.update(couponId(id),uploadPayload(body),file);}
}
