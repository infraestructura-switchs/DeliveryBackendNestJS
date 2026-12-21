import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { FeedbackService } from './feedback.service.js';

@ApiTags('Comentarios') @ApiCookieAuth()
@Controller('api/feedback') @UseGuards(SessionGuard, PermissionGuard)
export class FeedbackController {
  constructor(private readonly service: FeedbackService) {}
  @Get() @RequirePermission('feedback.read') list() { return this.service.list(); }
}
