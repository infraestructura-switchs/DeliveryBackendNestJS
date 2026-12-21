import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { DeliveryBoxesController } from './delivery-boxes.controller.js';
import { DeliveryBoxesService } from './delivery-boxes.service.js';
import { DeliveryBoxMediaService } from './delivery-box-media.service.js';

@Module({ imports: [AuthModule, DatabaseModule], controllers: [DeliveryBoxesController], providers: [DeliveryBoxesService, DeliveryBoxMediaService] })
export class DeliveryBoxesModule {}
