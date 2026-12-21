import { RateWriteDatabase } from './rate-write-database.js';
import { Module } from '@nestjs/common'
import { AppConfig } from '../config/app-config.js'
import { ReadDatabase } from './read-database.js'

@Module({ providers: [AppConfig, ReadDatabase, RateWriteDatabase], exports: [AppConfig, ReadDatabase, RateWriteDatabase] })
export class DatabaseModule {}
