import { Body, Controller, Delete, Headers, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { MobileAddressService } from './mobile-address.service.js';

@Controller('api/mobile/v1/client/addresses')
export class MobileAddressController {
  constructor(private readonly addresses: MobileAddressService) {}
  @Post() @HttpCode(200)
  create(@Headers('authorization') auth: string | undefined, @Body() body: Record<string, unknown>) {
    return this.addresses.save(auth, body);
  }
  @Patch(':id')
  update(@Headers('authorization') auth: string | undefined, @Body() body: Record<string, unknown>, @Param('id') id: string) {
    return this.addresses.save(auth, body, id);
  }
  @Delete(':id')
  remove(@Headers('authorization') auth: string | undefined, @Param('id') id: string) {
    return this.addresses.remove(auth, id);
  }
}
