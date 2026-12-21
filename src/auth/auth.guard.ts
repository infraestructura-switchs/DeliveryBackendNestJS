import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'
import { AuthService } from './auth.service.js'
import { equalTokens, SESSION_COOKIE } from './session-store.js'
import { AppConfig } from '../config/app-config.js'
import type { AuthenticatedRequest } from './auth.types.js'
import { AccessPolicy } from './access-policy.js'
import type { Permission } from './access-policy.js'

export function sessionToken(request: Request) {
  const cookies = (request.headers.cookie ?? '').split(';').map(s => s.trim()).filter(s => s.startsWith(SESSION_COOKIE + '='))
  return cookies.length === 1 ? cookies[0]!.slice(SESSION_COOKIE.length + 1) : ''
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const token = sessionToken(req)
    if (!token) throw new UnauthorizedException('Sesión requerida')
    req.adminSession = await this.auth.validate(token)
    req.principal = req.adminSession.principal
    return true
  }
}

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly config: AppConfig) {}
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>()
    if (!req.adminSession || !req.headers.origin || !this.config.settings.origins.includes(req.headers.origin)
      || !equalTokens(req.get('x-csrf-token') ?? '', req.adminSession.csrf)) {
      throw new ForbiddenException('Solicitud denegada')
    }
    return true
  }
}

export const REQUIRED_PERMISSION = 'requiredPermission'
export const RequirePermission = (permission: Permission) => SetMetadata(REQUIRED_PERMISSION, permission)
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly policy: AccessPolicy) {}
  canActivate(context: ExecutionContext) {
    const permission = this.reflector.getAllAndOverride<string>(REQUIRED_PERMISSION, [context.getHandler(), context.getClass()])
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>()
    if (!permission || !this.policy.allows(req.principal, permission)) throw new ForbiddenException('Acceso denegado')
    return true
  }
}
