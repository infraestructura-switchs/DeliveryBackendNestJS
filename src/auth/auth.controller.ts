import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common'
import { ApiCookieAuth, ApiProperty, ApiTags } from '@nestjs/swagger'
import { IsString, Length } from 'class-validator'
import type { Request, Response } from 'express'
import { AppConfig } from '../config/app-config.js'
import { AuthService } from './auth.service.js'
import { CsrfGuard, sessionToken, SessionGuard } from './auth.guard.js'
import { SESSION_COOKIE, SESSION_MS } from './session-store.js'
import type { AuthenticatedRequest } from './auth.types.js'

class LoginDto {
  @ApiProperty() @IsString() @Length(1, 254) username!: string
  @ApiProperty({ writeOnly: true }) @IsString() @Length(1, 1024) password!: string
}

@ApiTags('session')
@Controller('api/session')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly config: AppConfig) {}

  private checkOrigin(req: Request) {
    if (!req.headers.origin || !this.config.settings.origins.includes(req.headers.origin)) throw new ForbiddenException('Origen denegado')
  }

  @Post() @HttpCode(200)
  async login(@Body() body: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.checkOrigin(req)
    const { token, entry } = await this.auth.login(body.username, body.password, req.ip ?? req.socket.remoteAddress ?? 'local', sessionToken(req))
    res.cookie(SESSION_COOKIE, token, { httpOnly: true, secure: this.config.settings.secureCookie, sameSite: 'strict', path: '/api', maxAge: SESSION_MS })
    return { role: entry.principal.role, csrf: entry.csrf, expiresAt: entry.expires }
  }

  @Get() @UseGuards(SessionGuard) @ApiCookieAuth()
  session(@Req() req: AuthenticatedRequest) { return { role: req.principal.role, csrf: req.adminSession.csrf, expiresAt: req.adminSession.expires } }

  @Delete() @HttpCode(204) @UseGuards(SessionGuard, CsrfGuard) @ApiCookieAuth()
  logout(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    this.checkOrigin(req)
    this.auth.revoke(sessionToken(req))
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: this.config.settings.secureCookie, sameSite: 'strict', path: '/api' })
  }
}
