import { Body, Controller, Get, Headers, HttpCode, NotFoundException, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { MobileAuthService, MobileKind } from './mobile-auth.js';

@Controller('api/mobile/v1/:kind')
export class MobileAuthController {
  constructor(private readonly auth: MobileAuthService) {}

  private kind(value: string): MobileKind {
    if (value !== 'client' && value !== 'rider') {
      throw new NotFoundException();
    }
    return value;
  }

  @Post('login')
  @HttpCode(200)
  login(@Param('kind') kind: string, @Body() body: { mobile?: unknown; password?: unknown }, @Req() req: Request) {
    return this.auth.login(this.kind(kind), body, req.socket.remoteAddress ?? 'unknown');
  }

  @Get('session')
  async session(@Param('kind') kind: string, @Headers('authorization') authorization?: string) {
    const identity = await this.auth.authenticate(this.kind(kind), authorization);
    return { user_id: String(identity.user_id), profile_id: identity.profile_id };
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Param('kind') kind: string, @Headers('authorization') authorization?: string) {
    return this.auth.logout(this.kind(kind), authorization);
  }

  @Post('password')
  @HttpCode(200)
  password(@Param('kind') kind: string, @Headers('authorization') authorization: string | undefined,
    @Body() body: { current_password?: unknown; new_password?: unknown }) {
    return this.auth.changePassword(this.kind(kind), authorization, body?.current_password, body?.new_password);
  }
}
