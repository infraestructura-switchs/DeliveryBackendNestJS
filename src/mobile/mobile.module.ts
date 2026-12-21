import { Module } from '@nestjs/common';
import { MobileAuthController } from './mobile-auth.controller.js';
import { MobileAuthService } from './mobile-auth.js';
import { MobileDatabase } from './mobile-database.js';
import { MobileReadController } from './mobile-read.controller.js';
import { MobileReadService } from './mobile-read.service.js';
import { MobileIdentityController } from './mobile-identity.controller.js';
import { MobileIdentityService } from './mobile-identity.service.js';
import { MobileAddressController } from './mobile-address.controller.js';
import { MobileAddressService } from './mobile-address.service.js';
import { MobileOrdersController } from './mobile-orders.controller.js';
import { MobileOrdersService } from './mobile-orders.service.js';
import { MobileRiderOrdersController } from './mobile-rider-orders.controller.js';
import { MobileRiderOrdersService } from './mobile-rider-orders.service.js';
import { MobileDeliveryController } from './mobile-delivery.controller.js';
import { MobileDeliveryService } from './mobile-delivery.service.js';
import { MobileFinanceController } from './mobile-finance.controller.js';
import { MobileFinanceService } from './mobile-finance.service.js';

@Module({ controllers: [MobileAuthController, MobileReadController, MobileIdentityController, MobileAddressController, MobileOrdersController, MobileRiderOrdersController, MobileDeliveryController, MobileFinanceController],
  providers: [MobileAuthService, MobileDatabase, MobileReadService, MobileIdentityService, MobileAddressService, MobileOrdersService, MobileRiderOrdersService, MobileDeliveryService, MobileFinanceService] })
export class MobileModule {}
