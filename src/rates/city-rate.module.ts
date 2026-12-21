import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module.js'
import { DatabaseModule } from '../database/database.module.js'
import { CityRateController } from './city-rate.controller.js'
import { CityRateService } from './city-rate.service.js'
import { CityRateRepository } from './city-rate.repository.js'

@Module({ imports: [AuthModule, DatabaseModule], controllers: [CityRateController], providers: [CityRateRepository, CityRateService] })
export class CityRateModule {}
