import { BadRequestException, Controller, Get, Injectable, NotFoundException, Param, Query, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { ReadDatabase } from '../database/read-database.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { FINANCE_QUERIES as Q } from './finance-queries.js';
import { commissionDateRange } from './commission-report.js';

type Row = Record<string, unknown>;
const text = (value: unknown) => value == null ? null : String(value);
const amount = (value: unknown) => value == null ? null : Number(value);
export function cashFilters(from: unknown, to: unknown, rider: unknown, status: unknown) {
  const [start, end] = commissionDateRange(from, to);
  const riderId = rider == null || rider === '' || rider === '0' ? 0 : positiveId(rider);
  const state = status == null ? '' : String(status);
  if (!['', 'open', 'closed', 'pending_approval'].includes(state)) throw new BadRequestException('Estado de caja invÃ¡lido.');
  return [start + ' 00:00:00', end + ' 23:59:59', riderId, riderId, state, state] as const;
}
export function cashSession(row: Row) {
  return {
    id: text(row.id), riderId: text(row.rider_id), riderName: text(row.rider_name),
    status: text(row.status), openedAt: text(row.opened_at), closedAt: text(row.closed_at),
    openingFloat: amount(row.opening_float), expectedCash: amount(row.expected_cash),
    countedCash: amount(row.counted_cash), discrepancy: amount(row.discrepancy), closingNote: text(row.closing_note),
  };
}
@Injectable()
export class CashRegisterService {
  constructor(private readonly db: ReadDatabase) {}
  private async available() {
    const rows = await this.db.select<Row>(Q.cashTables, []);
    if (Number(rows[0]?.present) !== 2) throw new ServiceUnavailableException('Las cajas no estÃ¡n disponibles.');
  }
  async list(from: unknown, to: unknown, rider: unknown, status: unknown) {
    const filters = cashFilters(from, to, rider, status);
    await this.available();
    const [sessions, riders, held] = await Promise.all([
      this.db.select<Row>(Q.cashSessions, filters), this.db.select<Row>(Q.cashRiders, []), this.db.select<Row>(Q.cashHeldTotal, []),
    ]);
    return { sessions: sessions.map(cashSession), riders: riders.map(r => ({ id: text(r.id), name: text(r.name) })), openCount: sessions.filter(s => s.status === 'open').length, pendingCount: sessions.filter(s => s.status === 'pending_approval').length, heldTotal: amount(held[0]?.t) ?? 0 };
  }
  async detail(id: number) {
    await this.available();
    const sessions = await this.db.select<Row>(Q.cashSession, [id]);
    const session = sessions[0];
    if (!session) throw new NotFoundException('Caja no encontrada.');
    const [summary, transactions, riders] = await Promise.all([
      this.db.select<Row>(Q.cashSummary, [id]), this.db.select<Row>(Q.cashTransactions, [id]),
      this.db.select<Row>(Q.cashRiderName, [session.rider_id]),
    ]);
    const totals = summary[0] ?? {};
    return {
      session: cashSession({ ...session, rider_name: riders[0]?.name }),
      summary: { held: amount(totals.held), delivered: amount(totals.delivered), otherSale: amount(totals.other_sale), salesCount: amount(totals.sales_count) },
      transactions: transactions.map(t => ({
        id: text(t.id), happenedAt: text(t.happened_at), type: text(t.type), reason: text(t.reason),
        orderId: text(t.order_id), orderCode: text(t.order_code), amount: amount(t.amount),
        handoverStatus: text(t.handover_status), collectedAmount: amount(t.collected_amount), changeAmount: amount(t.change_amount),
      })),
    };
  }
}
@Controller('api/finance/cash-sessions')
@UseGuards(SessionGuard, PermissionGuard)
@RequirePermission('finance.read')
export class CashRegisterController {
  constructor(private readonly service: CashRegisterService) {}
  @Get()
  list(@Query('from') from: string, @Query('to') to: string, @Query('rider') rider?: string, @Query('status') status?: string) {
    return this.service.list(from, to, rider, status);
  }
  @Get(':id')
  detail(@Param('id') id: string) { return this.service.detail(positiveId(id)); }
}
