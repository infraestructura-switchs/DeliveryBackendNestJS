import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { MobileOrdersService } from './mobile-orders.service.js';

@Controller('api/mobile/v1/client/orders')
export class MobileOrdersController {
  constructor(private readonly orders: MobileOrdersService) {}
  @Post('quote') @HttpCode(200)
  quote(@Headers('authorization') auth: string | undefined, @Body() body: Record<string, unknown>) {
    return this.orders.quote(auth, body);
  }
  @Post() @HttpCode(200)
  create(@Headers('authorization') auth: string | undefined, @Body() body: Record<string, unknown>) {
    return this.orders.create(auth, body);
  }
}
