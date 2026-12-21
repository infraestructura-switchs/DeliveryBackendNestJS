import { isIsolatedManualLab } from '../config/isolated-manual-lab.js';
import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,HttpException,Injectable,NotFoundException,Param,Post,Req,ServiceUnavailableException,UseGuards} from '@nestjs/common';
import type {PoolConnection} from 'mariadb';
import type {AuthenticatedRequest,Principal} from '../auth/auth.types.js';
import {CsrfGuard,PermissionGuard,RequirePermission,SessionGuard} from '../auth/auth.guard.js';
import {positiveId} from '../clients-allies/partners.service.js';
import {RateWriteDatabase} from '../database/rate-write-database.js';
import {resolvePhpActor} from '../system-admin/admin-identity.js';

type Row=Record<string,unknown>;
export function cashApprovalNote(value:unknown){
 if(value==null)return '';
 if(typeof value!=='string'||value.length>191)throw new BadRequestException('Nota inválida');
 return value;
}
export function cashHandoverStatus(value:unknown){
 if(value!=='held'&&value!=='delivered')throw new BadRequestException('Entrega inválida');
 return value;
}
export function cashWritesEnabled(){
    if(isIsolatedManualLab()) return process.env.CASH_WRITES_ENABLED==='true';
 return process.env.NODE_ENV==='test'&&process.env.CASH_WRITES_ENABLED==='true'&&
  process.env.DB_HOST==='127.0.0.1'&&process.env.DB_PORT==='3339'&&process.env.DB_NAME==='delivery_qa'&&
  !!process.env.DB_WRITE_USER&&!!process.env.DB_WRITE_PASSWORD_FILE&&!!process.env.DB_USER&&process.env.DB_WRITE_USER!==process.env.DB_USER;
}
async function sessionLock(c:PoolConnection,id:number){
 if(!Number.isSafeInteger(id)||id<1)throw new BadRequestException();
 const [session]=await c.execute('SELECT id,status,closing_note FROM cash_register_sessions WHERE id=? FOR UPDATE',[id]) as Row[];
 if(!session)throw new NotFoundException('Caja no encontrada');return session;
}
@Injectable()
export class CashRegisterOperationsService{
 constructor(private readonly writer:RateWriteDatabase){}
 private async write(fn:(c:PoolConnection)=>Promise<void>){
  if(!cashWritesEnabled())throw new ServiceUnavailableException('Escritura de caja disponible solo en QA sintético');
  try{await this.writer.transaction(fn);return {ok:true};}
  catch(e){if(e instanceof HttpException)throw e;throw new ServiceUnavailableException('No fue posible completar la operación');}
 }
 async approve(sessionId:number,note:unknown,principal:Principal){
  if(!principal||principal.role!==1)throw new ForbiddenException();
  const clean=cashApprovalNote(note);
  return this.write(async c=>{
   const actor=await resolvePhpActor(c,principal.id);
   const session=await sessionLock(c,sessionId);
   if(session.status!=='pending_approval')throw new ConflictException('Caja sin aprobación pendiente');
   const closing=clean!==''?String(session.closing_note??'')+'\n'+clean:null;
   if(closing!==null)await c.execute("UPDATE cash_register_sessions SET status='closed',approved_by=?,approved_at=NOW(),updated_at=NOW(),closing_note=? WHERE id=?",[actor.id,closing.trim(),sessionId]);
   else await c.execute("UPDATE cash_register_sessions SET status='closed',approved_by=?,approved_at=NOW(),updated_at=NOW() WHERE id=?",[actor.id,sessionId]);
  });
 }
 async handover(sessionId:number,transactionId:number,status:unknown,principal:Principal){
  if(!principal||![1,4].includes(principal.role))throw new ForbiddenException();
  const next=cashHandoverStatus(status);
  if(!Number.isSafeInteger(transactionId)||transactionId<1)throw new BadRequestException();
  return this.write(async c=>{
   const actor=await resolvePhpActor(c,principal.id);
   await sessionLock(c,sessionId);
   const [txn]=await c.execute('SELECT id,type FROM cash_register_transactions WHERE id=? AND cash_register_session_id=? FOR UPDATE',[transactionId,sessionId]) as Row[];
   if(!txn)throw new NotFoundException('Movimiento no encontrado');
   if(txn.type!=='cash_sale')throw new ConflictException('El movimiento no es una venta en efectivo');
   await c.execute('UPDATE cash_register_transactions SET handover_status=?,handed_over_at='+
    (next==='delivered'?'NOW()':'NULL')+',handed_over_by=?,updated_at=NOW() WHERE id=? AND cash_register_session_id=?',
    [next,next==='delivered'?actor.id:null,transactionId,sessionId]);
  });
 }
}

function fields(body:unknown,allowed:string[]):Record<string,unknown>{
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))throw new BadRequestException();
 return body as Record<string,unknown>;
}
@Controller('api/finance/cash-operations') @UseGuards(SessionGuard,PermissionGuard)
export class CashRegisterOperationsController{
 constructor(private readonly service:CashRegisterOperationsService){}
 @Get('capabilities') @RequirePermission('finance.read')
 capabilities(@Req() req:AuthenticatedRequest){
  const enabled=cashWritesEnabled();return {canApprove:enabled&&req.principal.role===1,canHandover:enabled&&[1,4].includes(req.principal.role)};
 }
 @Post(':id/approve') @UseGuards(CsrfGuard) @RequirePermission('finance.validate')
 approve(@Param('id') id:string,@Body() body:unknown,@Req() req:AuthenticatedRequest){
  return this.service.approve(positiveId(id),cashApprovalNote(fields(body,['note']).note),req.principal);
 }
 @Post(':id/transactions/:transactionId/handover') @UseGuards(CsrfGuard) @RequirePermission('finance.validate')
 handover(@Param('id') id:string,@Param('transactionId') transactionId:string,@Body() body:unknown,@Req() req:AuthenticatedRequest){
  return this.service.handover(positiveId(id),positiveId(transactionId),cashHandoverStatus(fields(body,['status']).status),req.principal);
 }
}
