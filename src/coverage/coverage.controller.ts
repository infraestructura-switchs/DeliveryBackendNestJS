import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { rateId } from '../rates/city-rate.service.js';
import { CoverageService, coverageKind } from './coverage.service.js';

@ApiTags('Cobertura')
@ApiCookieAuth()
@Controller('api/coverage')
@UseGuards(SessionGuard, PermissionGuard)
export class CoverageController {
  constructor(private readonly coverage: CoverageService) {}
  @Get(':kind') @RequirePermission('coverage.read')
  list(@Param('kind') kind: string) { return this.coverage.list(coverageKind(kind)); }
  @Get(':kind/options') @RequirePermission('coverage.read')
  options(@Param('kind') kind: string) { return this.coverage.options(coverageKind(kind)); }
  @Post(':kind') @UseGuards(CsrfGuard) @RequirePermission('coverage.create')
  create(@Param('kind') kind: string, @Body() body: unknown) { return this.coverage.create(coverageKind(kind), body); }
  @Put(':kind/:id') @UseGuards(CsrfGuard) @RequirePermission('coverage.update')
  update(@Param('kind') kind: string, @Param('id') id: string, @Body() body: unknown) { return this.coverage.update(coverageKind(kind), rateId(id), body); }
  @Delete(':kind/:id') @UseGuards(CsrfGuard) @RequirePermission('coverage.delete')
  remove(@Param('kind') kind: string, @Param('id') id: string) { return this.coverage.remove(coverageKind(kind), rateId(id)); }
}
