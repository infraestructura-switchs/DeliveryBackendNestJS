import { BadRequestException, Controller, Get, Injectable, Query, UseGuards } from '@nestjs/common';
import { PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { ReadDatabase } from '../database/read-database.js';
import { FINANCE_QUERIES as Q } from './finance-queries.js';

type LedgerRow = { created_at: Date | string; order_id: number | bigint | string | null; order_code: string | null; rider_name: string | null; payment_method: string | null; amount: number | string };
type PaymentTitle = { id: number | bigint | string; title: string | null };

export function commissionDateRange(from: unknown, to: unknown): [string, string] {
  const valid = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
  if (!valid(from) || !valid(to) || from > to) throw new BadRequestException('Seleccione un intervalo de fechas válido.');
  return [from, to];
}

export function commissionReportRows(rows: LedgerRow[], titles: PaymentTitle[]) {
  const payments = new Map(titles.map(t => [String(t.id), t.title]));
  const totals = new Map<string, number>();
  let total = 0;
  const items = rows.map(r => {
    const raw = String(r.payment_method ?? '').trim();
    const method = /^\d+$/.test(raw) ? (payments.get(raw) || raw) : raw;
    const amount = Number(r.amount);
    const safeAmount = Number.isFinite(amount) ? amount : 0;
    total += safeAmount;
    totals.set(method, (totals.get(method) ?? 0) + safeAmount);
    return {
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
      orderId: r.order_id == null ? null : String(r.order_id),
      orderCode: r.order_code,
      riderName: r.rider_name,
      paymentMethod: method,
      amount: safeAmount,
    };
  });
  return { items, total, byMethod: [...totals].map(([method, amount]) => ({ method, amount })) };
}

@Injectable()
export class CommissionReportService {
  constructor(private readonly db: ReadDatabase) {}
  async report(from: unknown, to: unknown) {
    const dates = commissionDateRange(from, to);
    const rows = await this.db.select<LedgerRow>(Q.commissionReport, [dates[0] + ' 00:00:00', dates[1] + ' 23:59:59']);
    const titles = await this.db.select<PaymentTitle>(Q.commissionPaymentTitles, []);
    return commissionReportRows(rows, titles);
  }
}

@Controller('api/finance')
@UseGuards(SessionGuard, PermissionGuard)
export class CommissionReportController {
  constructor(private readonly service: CommissionReportService) {}
  @Get('commission-report')
  @RequirePermission('reports.read')
  report(@Query('from') from: string, @Query('to') to: string) { return this.service.report(from, to); }
}
