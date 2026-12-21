import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { CountryCodesService } from './country-codes.service.js';

@ApiTags('Códigos de país') @ApiCookieAuth()
@Controller('api/country-codes') @UseGuards(SessionGuard,PermissionGuard)
export class CountryCodesController {
  constructor(private readonly service:CountryCodesService){}
  @Get() @RequirePermission('countryCodes.read') list(){return this.service.list();}
  @Post() @UseGuards(CsrfGuard) @RequirePermission('countryCodes.create') create(@Body() body:unknown){return this.service.save(body);}
  @Put(':id') @UseGuards(CsrfGuard) @RequirePermission('countryCodes.update') update(@Param('id') id:string,@Body() body:unknown){return this.service.save(body,CountryCodesService.id(id));}
  @Delete(':id') @UseGuards(CsrfGuard) @RequirePermission('countryCodes.delete') remove(@Param('id') id:string){return this.service.remove(CountryCodesService.id(id));}
}
