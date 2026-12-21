import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { homeId, SystemHomeService } from './home.service.js';

@ApiTags('Secciones de inicio') @ApiCookieAuth()
@Controller('api/system/home-sections') @UseGuards(SessionGuard,PermissionGuard)
export class SystemHomeController {
  constructor(private readonly home:SystemHomeService) {}
  @Get() @RequirePermission('systemHome.read')
  list(){return this.home.list();}
  @Get('options') @RequirePermission('systemHome.read')
  options(){return this.home.options();}
  @Post() @UseGuards(CsrfGuard) @RequirePermission('systemHome.create')
  create(@Body() body:unknown){return this.home.create(body);}
  @Put(':id') @UseGuards(CsrfGuard) @RequirePermission('systemHome.update')
  update(@Param('id') id:string,@Body() body:unknown){return this.home.update(homeId(id),body);}
  @Delete(':id') @UseGuards(CsrfGuard) @RequirePermission('systemHome.delete')
  remove(@Param('id') id:string){return this.home.remove(homeId(id));}
}
