import { Controller, Get, Injectable, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { ReadDatabase } from '../database/read-database.js';
import { READ_QUERIES as Q } from '../database/read-queries.js';

type Counts = { pending: string | number | null; assigned: string | number | null;
  processing: string | number | null; completed: string | number | null;
  cancelled: string | number | null; sales: string | null };
type Riders = { total: string | number; online: string | number };
type Recharge = { pending: string | number };
type QueueRow = { id: number; oid: string; status: string; ddate: string; order_date: string; rider_name: string | null };
type RiderRow = { id: number; name: string; a_status: number; neighborhood: string | null; active_orders: number | bigint };
@Injectable()
export class DashboardService {
  constructor(private readonly db: ReadDatabase) {}
  async get() {
    const [[counts], [riders], [recharge], queue, onlineRiders] = await Promise.all([
      this.db.select<Counts>(Q.counts), this.db.select<Riders>(Q.riders),
      this.db.select<Recharge>(Q.recharge), this.db.select<QueueRow>(Q.queue),
      this.db.select<RiderRow>(Q.onlineRiders),
    ]);
    return { pending: Number(counts?.pending ?? 0), assigned: Number(counts?.assigned ?? 0),
      processing: Number(counts?.processing ?? 0), completed: Number(counts?.completed ?? 0),
      cancelled: Number(counts?.cancelled ?? 0), sales: counts?.sales ?? '0.00',
      ridersOnline: Number(riders?.online ?? 0), ridersTotal: Number(riders?.total ?? 0),
      rechargePending: Number(recharge?.pending ?? 0), queue,
      onlineRiders: onlineRiders.map(r => ({ ...r, active_orders: Number(r.active_orders) })) };
  }
}
@ApiTags('tablero')
@ApiCookieAuth()
@Controller('api/dashboard')
@UseGuards(SessionGuard, PermissionGuard)
@RequirePermission('dashboard.read')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get()
  get() { return this.dashboard.get(); }
}
