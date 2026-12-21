import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { MobileIdentityService } from './mobile-identity.service.js';

@Controller('api/mobile/v1')
export class MobileIdentityController {
  constructor(private readonly identity: MobileIdentityService) {}
  @Get('identification-documents')
  documents() { return this.identity.documents(); }
  @Post('client/register') @HttpCode(200)
  register(@Body() body: Record<string, unknown>, @Req() req: Request) {
    return this.identity.register(body, req.socket.remoteAddress ?? 'unknown');
  }
  @Post('client/register/verify') @HttpCode(200)
  verify(@Body() body: Record<string, unknown>) {
    return this.identity.verifyRegistration(body?.challenge_id, body?.code);
  }
  @Post(':kind/recovery/request') @HttpCode(200)
  request(@Param('kind') kind: string, @Body() body: Record<string, unknown>, @Req() req: Request) {
    if (kind !== 'client' && kind !== 'rider') throw new NotFoundException();
    return this.identity.requestReset(kind, body?.identifier, req.socket.remoteAddress ?? 'unknown');
  }
  @Post(':kind/recovery/confirm') @HttpCode(200)
  confirm(@Param('kind') kind: string, @Body() body: Record<string, unknown>) {
    if (kind !== 'client' && kind !== 'rider') throw new NotFoundException();
    return this.identity.reset(kind, body?.challenge_id, body?.code, body?.new_password);
  }
}
