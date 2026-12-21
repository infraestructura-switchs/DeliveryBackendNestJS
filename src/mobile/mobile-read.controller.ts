import { Controller, Get, Headers, HttpCode, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { MobileReadService } from './mobile-read.service.js';

@Controller('api/mobile/v1')
export class MobileReadController {
  constructor(private readonly reads: MobileReadService) {}
  @Get('catalog/categories')
  categories(@Headers('authorization') auth?: string) { return this.reads.categories(auth); }
  @Get('catalog/products')
  products(@Headers('authorization') auth: string | undefined, @Query() query: Record<string, unknown>) {
    return this.reads.products(auth, query);
  }
  @Get('coverage/areas')
  areas(@Headers('authorization') auth: string | undefined, @Query('city_id') city: unknown) {
    return this.reads.areas(auth, city);
  }
  @Get('client/addresses')
  addresses(@Headers('authorization') auth?: string) { return this.reads.addresses(auth); }
  @Get(':kind/notifications')
  notifications(@Param('kind') kind: string, @Headers('authorization') auth?: string) {
    if (kind !== 'client' && kind !== 'rider') throw new NotFoundException();
    return this.reads.notifications(kind, auth);
  }
  @Post('client/notifications/:id/read')
  @HttpCode(200)
  readNotification(@Param('id') id: string, @Headers('authorization') auth?: string) {
    return this.reads.markNotificationRead(auth, id);
  }
  @Get(':kind/orders')
  orders(@Param('kind') kind: string, @Headers('authorization') auth: string | undefined,
    @Query() query: Record<string, unknown>) {
    if (kind !== 'client' && kind !== 'rider') throw new NotFoundException();
    return this.reads.orders(kind, auth, query);
  }
  @Get(':kind/orders/:id')
  order(@Param('kind') kind: string, @Param('id') id: string, @Headers('authorization') auth?: string) {
    if (kind !== 'client' && kind !== 'rider') throw new NotFoundException();
    return this.reads.order(kind, auth, id);
  }
  @Get(':kind/orders/:id/timeline')
  timeline(@Param('kind') kind: string, @Param('id') id: string, @Headers('authorization') auth?: string) {
    if (kind !== 'client' && kind !== 'rider') throw new NotFoundException();
    return this.reads.timeline(kind,auth,id);
  }
  @Get(':kind/profile')
  profile(@Param('kind') kind: string, @Headers('authorization') auth?: string) {
    if (kind !== 'client' && kind !== 'rider') throw new NotFoundException();
    return this.reads.profile(kind, auth);
  }
}
