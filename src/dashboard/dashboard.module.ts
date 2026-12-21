import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { DashboardController, DashboardService } from './dashboard.js';
@Module({ imports: [DatabaseModule, AuthModule], controllers: [DashboardController], providers: [DashboardService] })
export class DashboardModule {}
