import { Module } from '@nestjs/common'
import { DatabaseModule } from '../database/database.module.js'
import { AuthController } from './auth.controller.js'
import { CsrfGuard, PermissionGuard, SessionGuard } from './auth.guard.js'
import { AccessPolicy } from './access-policy.js'
import { AuthService } from './auth.service.js'
import { SessionStore } from './session-store.js'
import { AdminRepository } from './admin.repository.js'

@Module({ imports: [DatabaseModule], controllers: [AuthController], providers: [AdminRepository, AuthService, SessionStore, SessionGuard, PermissionGuard, AccessPolicy, CsrfGuard],
  exports: [AuthService, SessionGuard, PermissionGuard, AccessPolicy, CsrfGuard] })
export class AuthModule {}
