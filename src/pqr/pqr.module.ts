import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { PqrController } from './pqr.controller.js';
import { PqrService } from './pqr.service.js';

@Module({imports:[AuthModule,DatabaseModule],controllers:[PqrController],providers:[PqrService]})
export class PqrModule {}
