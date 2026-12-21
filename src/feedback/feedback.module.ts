import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { FeedbackController } from './feedback.controller.js';
import { FeedbackService } from './feedback.service.js';

@Module({ imports: [AuthModule, DatabaseModule], controllers: [FeedbackController], providers: [FeedbackService] })
export class FeedbackModule {}
