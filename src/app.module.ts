import { MobileModule } from './mobile/mobile.module.js';
import { SystemMediaModule } from './system-media/system-media.module.js';
import { SystemTemplatesModule } from './system-templates/system-templates.module.js';
import { SystemBannersModule } from './system-banners/system-banners.module.js';
import { SystemSettingsModule } from './system-settings/settings.module.js';
import { SystemAdminModule } from './system-admin/system-admin.module.js';
import { SystemCouponsModule } from './system-coupons/coupon.module.js';
import { SystemHomeModule } from './system-home/home.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { RidersModule } from './riders/riders.module.js';
import { PartnersModule } from './clients-allies/partners.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { CoverageModule } from './coverage/coverage.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { Module } from '@nestjs/common'
import { AuthModule } from './auth/auth.module.js'
import { DatabaseModule } from './database/database.module.js'
import { ReadDatabase } from './database/read-database.js'
import { Controller, Get } from '@nestjs/common'
import { CityRateModule } from './rates/city-rate.module.js'
import { FeedbackModule } from './feedback/feedback.module.js'
import { PqrModule } from './pqr/pqr.module.js'
import { DeliveryBoxesModule } from './delivery-boxes/delivery-boxes.module.js'
import { CountryCodesModule } from './country-codes/country-codes.module.js'
import { READ_QUERIES } from './database/read-queries.js'

@Controller('api/health')
class HealthController {
  constructor(private readonly db: ReadDatabase) {}
  @Get() async health() { await this.db.select(READ_QUERIES.health); return { status: 'ok' } }
}

@Module({ imports: [MobileModule, PqrModule, CountryCodesModule, DeliveryBoxesModule, FeedbackModule, SystemMediaModule, SystemTemplatesModule, SystemBannersModule, SystemSettingsModule, SystemAdminModule, SystemCouponsModule, SystemHomeModule, FinanceModule, OrdersModule, RidersModule, PartnersModule, CatalogModule, CoverageModule, DashboardModule, DatabaseModule, AuthModule, CityRateModule], controllers: [HealthController] })
export class AppModule {}
