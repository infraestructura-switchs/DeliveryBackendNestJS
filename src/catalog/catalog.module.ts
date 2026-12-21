import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { CatalogController, TimeslotController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { CatalogWriteGuard } from './catalog-write.guard.js';
import { CatalogMedia } from './catalog-media.js';
@Module({imports:[AuthModule,DatabaseModule],controllers:[CatalogController,TimeslotController],providers:[CatalogService,CatalogMedia,CatalogWriteGuard]})
export class CatalogModule {}
