import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { SystemHomeController } from './home.controller.js';
import { SystemHomeService } from './home.service.js';
@Module({imports:[AuthModule,DatabaseModule],controllers:[SystemHomeController],providers:[SystemHomeService]})
export class SystemHomeModule {}
