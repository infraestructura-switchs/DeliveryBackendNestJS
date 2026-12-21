import { CashRegisterOperationsController, CashRegisterOperationsService } from './cash-register-operations.js';
import { CashRegisterController, CashRegisterService } from './cash-register.js';
import { CommissionReportController, CommissionReportService } from './commission-report.js';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { Body, Controller, Get, Module, Param, Patch, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { CsrfGuard, PermissionGuard, RequirePermission, SessionGuard } from '../auth/auth.guard.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { FinanceService } from './finance.service.js';
@Controller('api/finance') @UseGuards(SessionGuard,PermissionGuard)
class FinanceController {
  constructor(private readonly service:FinanceService){}
  @Get('recharges') @RequirePermission('finance.read') list(){return this.service.list();}
  @Get('reports') @RequirePermission('reports.read') reports(){return this.service.reports();}
  @Patch('recharges/:id') @UseGuards(CsrfGuard) @RequirePermission('finance.validate')
  decide(@Param('id') id:string,@Body() body:unknown,@Req() req:AuthenticatedRequest){return this.service.decide(positiveId(id),body,req.principal.id);}
}
@Module({imports:[AuthModule,DatabaseModule],controllers:[FinanceController,CommissionReportController,CashRegisterController,CashRegisterOperationsController],providers:[FinanceService,CommissionReportService,CashRegisterService,CashRegisterOperationsService]})
export class FinanceModule {}
