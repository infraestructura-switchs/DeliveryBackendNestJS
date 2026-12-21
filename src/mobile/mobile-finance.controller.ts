import { Body, Controller, Get, Headers, HttpCode, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { MobileFinanceService } from './mobile-finance.service.js';
@Controller('api/mobile/v1')
export class MobileFinanceController {
  constructor(private readonly finance: MobileFinanceService) {}
  @Get('client/wallet')
  wallet(@Headers('authorization') auth?: string) { return this.finance.wallet(auth); }
  @Get('rider/cash')
  cash(@Headers('authorization') auth?: string) { return this.finance.cash(auth); }
  @Post('rider/cash/open') @HttpCode(200)
  open(@Headers('authorization') auth: string | undefined, @Body() b: Record<string,unknown>) { return this.finance.open(auth,b?.opening_float); }
  @Post('rider/cash/close') @HttpCode(200)
  close(@Headers('authorization') auth: string | undefined, @Body() b: Record<string,unknown>) { return this.finance.close(auth,b); }
  @Post('rider/cash/transactions/:id/handover') @HttpCode(200)
  handover(@Headers('authorization') auth: string | undefined, @Param('id') id: string, @Body() b: Record<string,unknown>) { return this.finance.handover(auth,id,b?.status); }
  @Get('rider/ledger')
  ledger(@Headers('authorization') auth: string | undefined, @Query('limit') limit?: string, @Query('offset') offset?: string) { return this.finance.ledger(auth,limit,offset); }
  @Get('rider/earnings')
  earnings(@Headers('authorization') auth?: string) { return this.finance.earnings(auth); }
  @Post('rider/recharges') @HttpCode(200)
  recharge(@Headers('authorization') auth: string | undefined, @Body() b: Record<string,unknown>) { return this.finance.recharge(auth,b); }
  @Get('rider/cash/report')
  report(@Headers('authorization') auth: string | undefined, @Query('from') from: string, @Query('to') to: string) { return this.finance.report(auth,from,to); }
  @Get(':kind/order-issues')
  issues(@Headers('authorization') auth: string | undefined, @Param('kind') kind: string) {
    if (kind!=='client' && kind!=='rider') throw new NotFoundException();
    return this.finance.issues(auth,kind);
  }
}
