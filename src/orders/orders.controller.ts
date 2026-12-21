import { BadRequestException, Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type {AuthenticatedRequest} from '../auth/auth.types.js';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { OrdersService } from './orders.service.js';
function field(body:unknown,key:string):unknown {
  if(!body||typeof body!=='object'||Object.keys(body).some(k=>k!==key))throw new BadRequestException();
  return (body as Record<string,unknown>)[key];
}
@ApiTags('Pedidos') @ApiCookieAuth()
@Controller('api/orders') @UseGuards(SessionGuard,PermissionGuard)
export class OrdersController {
  constructor(private readonly service:OrdersService){}
  @Get() @RequirePermission('orders.read') list(){return this.service.list();}
  @Post() @UseGuards(CsrfGuard) @RequirePermission('orders.update')
  create(@Body() body:unknown,@Req() req:AuthenticatedRequest){return this.service.create(body,req.principal.id);}
  @Get('map') @RequirePermission('orders.read') map(){return this.service.map();}
  @Get('distance-options') @RequirePermission('orders.read') distanceOptions(){return this.service.distanceOptions();}
  @Get('form-options') @RequirePermission('orders.read') formOptions(){return this.service.formOptions();}
  @Post('clients') @Header('Cache-Control','no-store') @UseGuards(CsrfGuard) @RequirePermission('orders.update')
  createClient(@Body() body:unknown){return this.service.createClient(body);}
  @Get('clients/:id/addresses') @RequirePermission('orders.read')
  addresses(@Param('id') id:string){return this.service.addresses(positiveId(id));}
  @Post('clients/:id/addresses') @UseGuards(CsrfGuard) @RequirePermission('orders.update')
  saveAddress(@Param('id') id:string,@Body() body:unknown){return this.service.saveAddress(positiveId(id),body);}
  @Post('delivery-quote') @HttpCode(200) @UseGuards(CsrfGuard) @RequirePermission('orders.read')
  deliveryQuote(@Body() body:unknown){return this.service.deliveryQuote(body);}
  @Post('rider-distances') @RequirePermission('orders.read') riderDistances(@Body() body:unknown){return this.service.riderDistances(body);}
  @Get('ratings') @RequirePermission('orderRatings.read') ratings(){return this.service.ratings();}
@Get(':id/products') @RequirePermission('orders.detail') products(@Param('id') id:string){return this.service.detailProducts(positiveId(id));}
@Get(':id/history') @RequirePermission('orders.detail') history(@Param('id') id:string){return this.service.detailHistory(positiveId(id));}
@Get(':id') @RequirePermission('orders.detail') detail(@Param('id') id:string){return this.service.detail(positiveId(id));}
  @Get(':id/candidates') @RequirePermission('orders.read') candidates(@Param('id') id:string){return this.service.candidates(positiveId(id));}
  @Patch(':id/status') @UseGuards(CsrfGuard) @RequirePermission('orders.update')
  status(@Param('id') id:string,@Body() b:unknown,@Req() req:AuthenticatedRequest){return this.service.status(positiveId(id),field(b,'status'),req.principal.id);}
  @Patch(':id/assign') @UseGuards(CsrfGuard) @RequirePermission('orders.update')
  assign(@Param('id') id:string,@Body() b:unknown,@Req() req:AuthenticatedRequest){return this.service.assign(positiveId(id),field(b,'rider_id'),req.principal.id);}
}
