import { Body, Controller, Headers, HttpCode, Param, Post } from '@nestjs/common';
import { MobileRiderOrdersService } from './mobile-rider-orders.service.js';

@Controller('api/mobile/v1/rider/orders')
export class MobileRiderOrdersController {
  constructor(private readonly orders: MobileRiderOrdersService) {}
  @Post(':id/respond') @HttpCode(200)
  respond(@Headers('authorization') auth: string | undefined, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.orders.respond(auth, id, body?.action);
  }
}
