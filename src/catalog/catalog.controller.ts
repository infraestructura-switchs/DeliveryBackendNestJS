import { Body, Controller, Delete, Get, Param, Post, Put, Res, UploadedFile, UploadedFiles, UseGuards, UseInterceptors, BadRequestException, NotFoundException } from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-express';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { CatalogWriteGuard } from './catalog-write.guard.js';
import { CatalogService, catalogId, catalogKind, type CatalogKind } from './catalog.service.js';
import { CatalogMedia, safeReference } from './catalog-media.js';
import type { CatalogFiles, CatalogUpload } from './image-validation.js';

const uploads=FileFieldsInterceptor([{name:'f_up',maxCount:1},{name:'pimg',maxCount:1},{name:'prel',maxCount:20}],
  {limits:{fileSize:2*1024*1024,files:22,fields:2,fieldSize:100*1024}});
function kind(v:string):CatalogKind {
  const k=catalogKind(v);if(k==='timeslots')throw new NotFoundException();return k;
}
function payload(body:Record<string,unknown>) {
  if(typeof body?.payload!=='string')return body;
  try{return JSON.parse(body.payload) as unknown;}catch{throw new BadRequestException('Datos inválidos');}
}
@ApiTags('Catálogo') @ApiCookieAuth()
@Controller('api/catalog') @UseGuards(SessionGuard,PermissionGuard)
export class CatalogController {
  constructor(private readonly catalog:CatalogService,private readonly media:CatalogMedia) {}
  @Get('options') @RequirePermission('catalog.read')
  options(){return this.catalog.options();}
  @Get('images/:folder/:file') @RequirePermission('catalog.read')
  async image(@Param('folder') folder:string,@Param('file') file:string,@Res() res:Response) {
    const {bytes,mime}=await this.media.read(safeReference(folder+'/'+file));
    res.setHeader('Content-Type',mime);res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','private, max-age=60');res.send(bytes);
  }
  @Post('import') @UseGuards(CsrfGuard) @RequirePermission('catalog.create')
  @UseInterceptors(FileInterceptor('csv',{limits:{fileSize:2*1024*1024,files:1,fields:2}}))
  importCsv(@UploadedFile() file:CatalogUpload|undefined) {return this.catalog.importCsv(file?[file]:undefined);}
  @Post('import/commit') @UseGuards(CsrfGuard) @RequirePermission('catalog.create')
  @UseInterceptors(FileInterceptor('csv',{limits:{fileSize:2*1024*1024,files:1,fields:2}}))
  commitCsv(@UploadedFile() file:CatalogUpload|undefined) {return this.catalog.commitCsv(file);}
  @Get(':kind') @RequirePermission('catalog.read')
  list(@Param('kind') k:string){return this.catalog.list(kind(k));}
  @Post(':kind') @UseGuards(CatalogWriteGuard, CsrfGuard) @RequirePermission('catalog.read') @UseInterceptors(uploads)
  create(@Param('kind') k:string,@Body() b:Record<string,unknown>,@UploadedFiles() f:CatalogFiles|undefined){
    return this.catalog.save(kind(k),payload(b),f??{});
  }
  @Put(':kind/:id') @UseGuards(CatalogWriteGuard, CsrfGuard) @RequirePermission('catalog.read') @UseInterceptors(uploads)
  update(@Param('kind') k:string,@Param('id') id:string,@Body() b:Record<string,unknown>,@UploadedFiles() f:CatalogFiles|undefined){
    return this.catalog.save(kind(k),payload(b),f??{},catalogId(id));
  }
  @Delete(':kind/:id') @UseGuards(CatalogWriteGuard, CsrfGuard) @RequirePermission('catalog.read')
  remove(@Param('kind') k:string,@Param('id') id:string){return this.catalog.remove(kind(k),catalogId(id));}
}
@ApiTags('Horarios') @ApiCookieAuth()
@Controller('api/timeslots') @UseGuards(SessionGuard,PermissionGuard)
export class TimeslotController {
  constructor(private readonly catalog:CatalogService){}
  @Get() @RequirePermission('timeslots.read')
  list(){return this.catalog.list('timeslots');}
  @Post() @UseGuards(CsrfGuard) @RequirePermission('timeslots.create')
  create(@Body() b:unknown){return this.catalog.save('timeslots',b,{});}
  @Put(':id') @UseGuards(CsrfGuard) @RequirePermission('timeslots.update')
  update(@Param('id') id:string,@Body() b:unknown){return this.catalog.save('timeslots',b,{},catalogId(id));}
  @Delete(':id') @UseGuards(CsrfGuard) @RequirePermission('timeslots.delete')
  remove(@Param('id') id:string){return this.catalog.remove('timeslots',catalogId(id));}
}
