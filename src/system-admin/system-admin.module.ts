import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { SystemAdminController } from './system-admin.controller.js';
import { SystemAdminService } from './system-admin.service.js';
import { SecurityUsersService } from './security-users.service.js';
import { ReferenceDataController, ReferenceDataService } from './reference-data.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [SystemAdminController, ReferenceDataController],
  providers: [SystemAdminService, SecurityUsersService, ReferenceDataService],
})
export class SystemAdminModule {}
