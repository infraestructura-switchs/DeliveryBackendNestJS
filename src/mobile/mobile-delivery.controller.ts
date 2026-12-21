import { Body, Controller, Headers, HttpCode, Param, Post } from '@nestjs/common';
import { MobileDeliveryService } from './mobile-delivery.service.js';
@Controller('api/mobile/v1/rider/orders')
export class MobileDeliveryController {
  constructor(private readonly delivery: MobileDeliveryService) {}
  @Post(':id/cancel') @HttpCode(200)
  cancel(@Headers('authorization') auth: string | undefined, @Param('id') id: string, @Body() body: Record<string,unknown>) {
    return this.delivery.cancel(auth,id,body?.comment);
  }
  @Post(':id/complete') @HttpCode(200)
  complete(@Headers('authorization') auth: string | undefined, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.delivery.complete(auth,id,body);
  }
}
