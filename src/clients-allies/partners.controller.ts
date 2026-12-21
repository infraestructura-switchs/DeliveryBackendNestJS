import { Body, Controller, Get, Param, Patch, Post, Put, Delete, Req, UseGuards, BadRequestException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { PartnersService, positiveId } from './partners.service.js';

@ApiTags('Clientes y aliados') @ApiCookieAuth()
@Controller('api') @UseGuards(SessionGuard,PermissionGuard)
export class PartnersController {
  constructor(private readonly service:PartnersService){}
  @Get('clients') @RequirePermission('clients.read')
  async clients(@Req() req:AuthenticatedRequest){
    const rows=await this.service.list('clients');
    if(req.principal.role===1)return rows;
    return rows.map(({user_id,...row})=>{void user_id;return row;});
  }
  @Get('clients/:id/addresses') @RequirePermission('clients.read')
  addresses(@Param('id') id:string){return this.service.clientAddresses(positiveId(id));}
  @Get('client-address-cities') @RequirePermission('clients.read')
  cities(){return this.service.clientCities();}
  @Post('clients/:id/addresses') @UseGuards(CsrfGuard) @RequirePermission('clients.update')
  createClientAddress(@Param('id') id:string,@Body() b:unknown){return this.service.saveClientAddress(positiveId(id),b);}
  @Put('clients/:id/addresses/:addressId') @UseGuards(CsrfGuard) @RequirePermission('clients.update')
  updateClientAddress(@Param('id') id:string,@Param('addressId') addressId:string,@Body() b:unknown){
    return this.service.saveClientAddress(positiveId(id),b,positiveId(addressId));
  }
  @Patch('clients/:id/status') @UseGuards(CsrfGuard) @RequirePermission('clients.update')
  status(@Param('id') id:string,@Body() body:unknown){
    const b=body as {status?:unknown};
    if(!b||Object.keys(b).some(k=>k!=='status')||![0,1,'0','1'].includes(b.status as number))throw new BadRequestException();
    return this.service.clientStatus(positiveId(id),Number(b.status));
  }
  @Post('clients/:id/wallet-credit') @UseGuards(CsrfGuard) @RequirePermission('clients.update')
  credit(@Param('id') id:string,@Body() body:unknown,@Req() req:AuthenticatedRequest){
    return this.service.creditWallet(positiveId(id),body,req.principal.id);
  }
  @Delete('clients/:id') @UseGuards(CsrfGuard) @RequirePermission('clients.update')
  deleteClient(@Param('id') id:string){return this.service.deleteClient(positiveId(id));}
  @Get('allies') @RequirePermission('allies.read')
  allies(){return this.service.list('allies');}
  @Get('allies/options') @RequirePermission('allies.write')
  options(){return this.service.options();}
  @Post('allies') @UseGuards(CsrfGuard) @RequirePermission('allies.write')
  create(@Body() b:unknown){return this.service.saveAlly(b);}
  @Put('allies/:id') @UseGuards(CsrfGuard) @RequirePermission('allies.write')
  update(@Param('id') id:string,@Body() b:unknown){return this.service.saveAlly(b,positiveId(id));}
  @Patch('allies/:id/deactivate') @UseGuards(CsrfGuard) @RequirePermission('allies.write')
  deactivate(@Param('id') id:string){return this.service.deactivate('ally',positiveId(id));}
  @Get('ally-addresses') @RequirePermission('allies.write')
  allyAddresses(){return this.service.list('allyAddresses');}
  @Post('ally-addresses') @UseGuards(CsrfGuard) @RequirePermission('allies.write')
  createAddress(@Body() b:unknown){return this.service.saveAddress(b);}
  @Put('ally-addresses/:id') @UseGuards(CsrfGuard) @RequirePermission('allies.write')
  updateAddress(@Param('id') id:string,@Body() b:unknown){return this.service.saveAddress(b,positiveId(id));}
  @Delete('ally-addresses/:id') @UseGuards(CsrfGuard) @RequirePermission('allies.write')
  deleteAddress(@Param('id') id:string){return this.service.deleteAddress(positiveId(id));}
  @Get('ally-boxes') @RequirePermission('allies.write')
  boxes(){return this.service.list('boxes');}
  @Get('allies/:id/boxes') @RequirePermission('allies.write')
  allyBoxes(@Param('id') id:string){return this.service.boxes(positiveId(id));}
  @Patch('ally-boxes/:id/deactivate') @UseGuards(CsrfGuard) @RequirePermission('allies.write')
  disableBox(@Param('id') id:string){return this.service.deactivate('box',positiveId(id));}
}
