import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { PqrService } from './pqr.service.js';

@Controller('api/pqr')
@UseGuards(SessionGuard,PermissionGuard)
export class PqrController {
  constructor(private readonly service:PqrService) {}
  @Get('open-count') @RequirePermission('pqr.read')
  count() { return this.service.count(); }
  @Get('cases') @RequirePermission('pqr.read')
  cases(@Query('status') status?:string,@Query('type') type?:string,@Query('overdue') overdue?:string,@Query('order') order?:string) {
    return this.service.cases(status,type,overdue,order);
  }
  @Get('cases/:id') @RequirePermission('pqr.read')
  detail(@Param('id') id:string) { return this.service.detail(id); }
  @Post('cases/:id/actions') @RequirePermission('pqr.attend') @UseGuards(CsrfGuard)
  action(@Param('id') id:string,@Req() req:AuthenticatedRequest,@Body() body:unknown) {
    return this.service.action(id,req.principal.id,body);
  }
  @Get('types') @RequirePermission('pqr.read')
  types() { return this.service.types(); }
  @Post('types') @RequirePermission('pqr.types') @UseGuards(CsrfGuard)
  create(@Body() body:unknown) { return this.service.saveType(undefined,body); }
  @Patch('types/:id') @RequirePermission('pqr.types') @UseGuards(CsrfGuard)
  update(@Param('id') id:string,@Body() body:unknown) { return this.service.saveType(id,body); }
  @Post('types/:id/toggle') @RequirePermission('pqr.types') @UseGuards(CsrfGuard)
  toggle(@Param('id') id:string) { return this.service.toggleType(id); }
}
