import { Module } from '@nestjs/common'
import { SystemMediaModule } from '../system-media/system-media.module.js';
import { AuthModule } from '../auth/auth.module.js'
import { DatabaseModule } from '../database/database.module.js'
import { SystemTemplatesController } from './system-templates.controller.js'
import { SystemTemplatesService } from './system-templates.service.js'

@Module({
  imports: [SystemMediaModule, AuthModule, DatabaseModule],
  controllers: [SystemTemplatesController],
  providers: [SystemTemplatesService],
})
export class SystemTemplatesModule {}
