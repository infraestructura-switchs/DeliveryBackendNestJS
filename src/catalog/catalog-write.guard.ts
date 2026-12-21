import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import type { Request } from 'express'
import { AccessPolicy, type Permission } from '../auth/access-policy.js'
import type { AuthenticatedRequest } from '../auth/auth.types.js'

@Injectable()
export class CatalogWriteGuard implements CanActivate {
  constructor(private readonly policy: AccessPolicy) {}
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest & Request>()
    const operation = ({ POST: 'create', PUT: 'update', DELETE: 'delete' } as const)[req.method as 'POST' | 'PUT' | 'DELETE']
    const kind = req.params.kind
    if (!operation || !['products', 'categories', 'subcategories'].includes(String(kind))) return false
    const permission = (kind === 'products' ? 'catalog.' + operation : 'catalog.taxonomy.' + operation) as Permission
    return this.policy.allows(req.principal, permission)
  }
}
