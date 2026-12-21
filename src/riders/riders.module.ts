import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { RidersController } from './riders.controller.js';
import { RidersService } from './riders.service.js';
import { RiderProfileService } from './rider-profile.service.js';
import { RiderOperationsService } from './rider-operations.service.js';
@Module({imports:[AuthModule,DatabaseModule],controllers:[RidersController],providers:[RidersService,RiderProfileService,RiderOperationsService]})
export class RidersModule {}
