import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import type { CatalogUpload } from '../catalog/image-validation.js';
import { DeliveryBoxesService } from './delivery-boxes.service.js';
import {BOX_TYPE_IMAGE_LIMIT} from './box-type-image.js';

function id(value: string) {
  if (!/^\d+$/.test(value)) throw new BadRequestException('Identificador inválido');
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 2147483647) throw new BadRequestException('Identificador inválido');
  return parsed;
}
function bodyValue(body: Record<string, unknown>) {
  if (typeof body?.payload !== 'string') return body;
  try { return JSON.parse(body.payload) as unknown; } catch { throw new BadRequestException('Datos inválidos'); }
}
const imageUpload = FileInterceptor('catimg', { limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 2, fieldSize: 100 * 1024 } });
const typeImageUpload=FileInterceptor('image',{limits:{fileSize:BOX_TYPE_IMAGE_LIMIT,files:1,fields:1,fieldSize:8192}});

@ApiTags('Cajas') @ApiCookieAuth()
@Controller('api/delivery-boxes') @UseGuards(SessionGuard, PermissionGuard)
export class DeliveryBoxesController {
  constructor(private readonly service: DeliveryBoxesService) {}

  @Get('image') @RequirePermission('deliveryBoxes.read')
  async image(@Query('ref') reference: string, @Res() response: Response) {
    const result = await this.service.image(reference);
    response.setHeader('Content-Type', result.contentType);
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.send(result.buffer);
  }

  @Get('types') @RequirePermission('deliveryBoxTypes.read') types() { return this.service.types(); }
  @Get('types/image') @RequirePermission('deliveryBoxTypes.read')
  async typeImage(@Query('ref') reference:string,@Res() response:Response) {
    const result=await this.service.typeImage(reference);
    response.setHeader('Content-Type',result.contentType);
    response.setHeader('Cache-Control','private, no-store');
    response.setHeader('X-Content-Type-Options','nosniff');
    response.send(result.buffer);
  }
  @Get('types/options') @RequirePermission('deliveryBoxes.read') typeOptions() { return this.service.typeOptions(); }
  @Post('types') @UseGuards(CsrfGuard) @RequirePermission('deliveryBoxTypes.write') @UseInterceptors(typeImageUpload)
  createType(@Body() value: Record<string,unknown>,@UploadedFile() file?:CatalogUpload) { return this.service.createType(bodyValue(value),file); }
  @Put('types/:id') @UseGuards(CsrfGuard) @RequirePermission('deliveryBoxTypes.write') @UseInterceptors(typeImageUpload)
  updateType(@Param('id') value: string, @Body() body: Record<string,unknown>,@UploadedFile() file?:CatalogUpload) {
    return this.service.updateType(id(value), bodyValue(body),file);
  }
  @Delete('types/:id') @UseGuards(CsrfGuard) @RequirePermission('deliveryBoxTypes.write') removeType(@Param('id') value: string) { return this.service.removeType(id(value)); }

  @Get() @RequirePermission('deliveryBoxes.read') boxes() { return this.service.boxes(); }
  @Post() @UseGuards(CsrfGuard) @RequirePermission('deliveryBoxes.write') @UseInterceptors(imageUpload)
  createBox(@Body() body: Record<string, unknown>, @UploadedFile() file?: CatalogUpload) { return this.service.saveBox(bodyValue(body), file); }
  @Put(':id') @UseGuards(CsrfGuard) @RequirePermission('deliveryBoxes.write') @UseInterceptors(imageUpload)
  updateBox(@Param('id') value: string, @Body() body: Record<string, unknown>, @UploadedFile() file?: CatalogUpload) {
    return this.service.saveBox(bodyValue(body), file, id(value));
  }
  @Delete(':id') @UseGuards(CsrfGuard) @RequirePermission('deliveryBoxes.write') removeBox(@Param('id') value: string) { return this.service.removeBox(id(value)); }
}
