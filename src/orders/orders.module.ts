import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { OrderExportController,OrderExportService } from './order-export.js';
@Module({imports:[AuthModule,DatabaseModule],controllers:[OrdersController,OrderExportController],providers:[OrdersService,OrderExportService]})
export class OrdersModule {}
