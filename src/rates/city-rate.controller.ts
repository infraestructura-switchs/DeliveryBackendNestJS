import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { CityRateService, rateId, validateRate } from './city-rate.service.js';

@ApiTags('tarifas')
@ApiCookieAuth()
@Controller('api/rates/cities')
@UseGuards(SessionGuard, PermissionGuard)
export class CityRateController {
  constructor(private readonly rates: CityRateService) {}
  @Get()
  @RequirePermission('cityRates.read')
  list(@Query() query: Record<string, unknown>) {
    if (Object.keys(query).length) throw new BadRequestException('Consulta inválida');
    return this.rates.list();
  }
  @Get('options')
  @RequirePermission('cityRates.read')
  cities() { return this.rates.cities(); }
  @Post()
  @UseGuards(CsrfGuard)
  @RequirePermission('cityRates.create')
  create(@Body() body: unknown) { return this.rates.create(validateRate(body)); }
  @Put(':id')
  @UseGuards(CsrfGuard)
  @RequirePermission('cityRates.update')
  update(@Param('id') id: string, @Body() body: unknown) { return this.rates.update(rateId(id), validateRate(body)); }
  @Delete(':id')
  @UseGuards(CsrfGuard)
  @RequirePermission('cityRates.delete')
  remove(@Param('id') id: string) { return this.rates.remove(rateId(id)); }
}
