import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { CountryCodesController } from './country-codes.controller.js';
import { CountryCodesService } from './country-codes.service.js';

@Module({ imports: [AuthModule, DatabaseModule], controllers: [CountryCodesController], providers: [CountryCodesService] })
export class CountryCodesModule{}
