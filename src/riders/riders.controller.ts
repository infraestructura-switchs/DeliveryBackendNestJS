import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Req, UseGuards, BadRequestException } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { RidersService } from './riders.service.js';
import { RiderProfileService } from './rider-profile.service.js';
import { RiderOperationsService } from './rider-operations.service.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';

@ApiTags('Repartidores') @ApiCookieAuth()
@Controller('api/riders') @UseGuards(SessionGuard,PermissionGuard)
export class RidersController {
  constructor(private readonly service:RidersService,private readonly profiles:RiderProfileService,private readonly operations:RiderOperationsService){}
  @Get() @RequirePermission('riders.read') list(){return this.service.list('riderList');}
  @Get('map') @RequirePermission('riders.read') map(){return this.service.map();}
  @Get('profile/options') @RequirePermission('riders.update') profileOptions(){return this.profiles.options();}
  @Get('profile/:id') @RequirePermission('riders.update') profile(@Param('id') id:string){return this.profiles.get(positiveId(id));}
  @Post('profile') @UseGuards(CsrfGuard) @RequirePermission('riders.update') createProfile(@Body() b:unknown){return this.profiles.save(b);}
  @Put('profile/:id') @UseGuards(CsrfGuard) @RequirePermission('riders.update') updateProfile(@Param('id') id:string,@Body() b:unknown){return this.profiles.save(b,positiveId(id));}
  @Patch('profile/:id/password') @UseGuards(CsrfGuard) @RequirePermission('riders.update') password(@Param('id') id:string,@Body() b:unknown){return this.profiles.password(positiveId(id),b);}
  @Get('ledger/options') @RequirePermission('finance.read') ledgerOptions(){return this.service.list('riderSelect');}
  @Get('ledger/:id') @RequirePermission('finance.read') ledger(@Param('id') id:string){return this.service.ledger(positiveId(id));}
  @Patch('ledger/:riderId/:id/waive') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.update')
  waive(@Param('riderId') rider:string,@Param('id') id:string,@Body() b:unknown){return this.operations.waive(positiveId(rider),id,b);}
  @Get('caps') @RequirePermission('riders.read') caps(){return this.operations.caps();}
  @Post('caps') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.update') createCap(@Req() req:AuthenticatedRequest,@Body() b:unknown){return this.operations.createCap(b,req.principal.id);}
  @Patch('caps/:id/revoke') @UseGuards(CsrfGuard) @RequirePermission('systemAdmin.update') revokeCap(@Param('id') id:string){return this.operations.revokeCap(positiveId(id));}
  @Get('boxes') @RequirePermission('riderBoxes.read') boxes(){return this.service.list('riderBoxList');}
  @Get('boxes/options') @RequirePermission('riderBoxes.read') options(){
    return Promise.all([this.service.list('riderSelect'),this.service.list('riderBoxOptions')]).then(([riders,boxes])=>({riders,boxes}));
  }
  @Patch(':id/status') @UseGuards(CsrfGuard) @RequirePermission('riders.update')
  status(@Param('id') id:string,@Body() body:unknown) {
    if(!body||typeof body!=='object'||Object.keys(body).some(k=>k!=='status'))throw new BadRequestException();
    return this.service.status(positiveId(id),(body as {status?:unknown}).status);
  }
  @Post('boxes') @UseGuards(CsrfGuard) @RequirePermission('riderBoxes.write')
  create(@Body() b:unknown){return this.service.saveBox(b);}
  @Put('boxes/:id') @UseGuards(CsrfGuard) @RequirePermission('riderBoxes.write')
  update(@Param('id') id:string,@Body() b:unknown){return this.service.saveBox(b,positiveId(id));}
  @Delete('boxes/:id') @UseGuards(CsrfGuard) @RequirePermission('riderBoxes.write')
  remove(@Param('id') id:string){return this.service.deactivateBox(positiveId(id));}
}
