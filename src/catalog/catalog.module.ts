import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { CatalogController, TimeslotController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { CatalogMedia } from './catalog-media.js';
@Module({imports:[AuthModule,DatabaseModule],controllers:[CatalogController,TimeslotController],providers:[CatalogService,CatalogMedia]})
export class CatalogModule {}
