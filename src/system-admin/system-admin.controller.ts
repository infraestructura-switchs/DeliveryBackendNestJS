import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { SystemAdminService } from './system-admin.service.js';
import { SecurityUsersService } from './security-users.service.js';

@Controller('api/system-admin')
@UseGuards(SessionGuard, PermissionGuard)
export class SystemAdminController {
  constructor(private readonly service: SystemAdminService, private readonly security:SecurityUsersService) {}
  @Get('security-users') @RequirePermission('systemAdmin.read')
  securityUsers(@Query('q') q?:string,@Query('type') type?:string,@Query('status') status?:string){
    return this.security.list(q,type,status);
  }
  @Get('security-users/:id') @RequirePermission('systemAdmin.read')
  securityUser(@Param('id') id:string){return this.security.detail(id);}
  @Put('security-users/:id') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.update')
  updateSecurityUser(@Param('id') id:string,@Body() body:unknown,@Req() req:AuthenticatedRequest){
    return this.security.updateIdentity(id,body,req.principal.id);
  }
  @Put('security-users/:id/password') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.update')
  updateSecurityPassword(@Param('id') id:string,@Body() body:unknown,@Req() req:AuthenticatedRequest){
    return this.security.updatePassword(id,body,req.principal.id);
  }
  @Get('profile') @RequirePermission('profile.read')
  profile(@Req() req: AuthenticatedRequest) { return this.service.profile(req.principal.id); }
  @Put('profile') @UseGuards(CsrfGuard) @RequirePermission('profile.update')
  updateProfile(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.service.updateProfile(req.principal.id, body);
  }
  @Get('admins') @RequirePermission('systemAdmin.read')
  list() { return this.service.list(); }
  @Get('admin-roles') @RequirePermission('systemAdmin.read')
  roles() { return this.service.roles(); }
  @Post('admins') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.create')
  create(@Req() req: AuthenticatedRequest, @Body() body: unknown) { return this.service.save(req.principal.id, undefined, body); }
  @Put('admins/:id') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.update')
  update(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.save(req.principal.id, id, body);
  }
  @Patch('admins/:id/status') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.update')
  status(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.status(req.principal.id, id, body);
  }
  @Delete('admins/:id') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.delete')
  remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.remove(req.principal.id, id);
  }
}
