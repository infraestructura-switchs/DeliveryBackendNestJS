import { Module } from '@nestjs/common';
import { SystemMediaModule } from '../system-media/system-media.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { SystemCouponsController } from './coupon.controller.js';
import { SystemCouponsService } from './coupon.service.js';
@Module({imports:[SystemMediaModule,AuthModule,DatabaseModule],controllers:[SystemCouponsController],providers:[SystemCouponsService]})
export class SystemCouponsModule {}
