import { Module } from '@nestjs/common'
import { SystemMediaModule } from '../system-media/system-media.module.js';
import { AuthModule } from '../auth/auth.module.js'
import { DatabaseModule } from '../database/database.module.js'
import { SystemBannersController } from './system-banners.controller.js'
import { SystemBannersService } from './system-banners.service.js'

@Module({
  imports: [SystemMediaModule, AuthModule, DatabaseModule],
  controllers: [SystemBannersController],
  providers: [SystemBannersService],
})
export class SystemBannersModule {}
