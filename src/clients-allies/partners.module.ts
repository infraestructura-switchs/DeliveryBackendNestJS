import { AuthModule } from '../auth/auth.module.js';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { PartnersController } from './partners.controller.js';
import { PartnersService } from './partners.service.js';
@Module({imports:[AuthModule,DatabaseModule],controllers:[PartnersController],providers:[PartnersService]})
export class PartnersModule {}
