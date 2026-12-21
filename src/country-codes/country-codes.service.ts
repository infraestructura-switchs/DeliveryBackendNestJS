import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ReadDatabase } from '../database/read-database.js';
import { RateWriteDatabase } from '../database/rate-write-database.js';
import { positiveId } from '../clients-allies/partners.service.js';
import { COUNTRY_CODES_LIST } from './country-codes.queries.js';

type Row=Record<string,unknown>;
function validate(value:unknown):{ccode:string;status:number}{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException('Datos inválidos');
  const body=value as Row;
  if(Object.keys(body).some(key=>key!=='ccode'&&key!=='status'))throw new BadRequestException('Datos inválidos');
  if(typeof body.ccode!=='string'||body.ccode==='')throw new BadRequestException('Datos inválidos');
  if(body.status!==0&&body.status!==1&&body.status!=='0'&&body.status!=='1')throw new BadRequestException('Datos inválidos');
  return {ccode:body.ccode,status:Number(body.status)};
}

@Injectable()
export class CountryCodesService {
  constructor(private readonly db:ReadDatabase,private readonly writer:RateWriteDatabase){}
  list(){return this.db.select<Row>(COUNTRY_CODES_LIST);}
  private fail(error:unknown):never{
    if(error instanceof HttpException)throw error;
    const errno=(error as {errno?:number})?.errno;
    if(errno===1451)throw new ConflictException('El registro tiene dependencias');
    if(errno===1264||errno===1366||errno===1406)throw new BadRequestException('Datos inválidos');
    throw new ServiceUnavailableException('No fue posible completar la operación');
  }
  async save(value:unknown,id?:number){
    const body=validate(value);
    try{await this.writer.transaction(async connection=>{
      if(id){const rows=await connection.execute('SELECT id FROM code WHERE id=? FOR UPDATE',[id]) as Row[];
        if(!rows.length)throw new NotFoundException('Registro no encontrado');}
      if(id)await connection.execute('UPDATE code SET ccode=?,status=? WHERE id=?',[body.ccode,body.status,id]);
      else await connection.execute('INSERT INTO code(ccode,status) VALUES (?,?)',[body.ccode,body.status]);
    });return {ok:true};}catch(error){return this.fail(error);}
  }
  async remove(id:number){
    try{await this.writer.transaction(async connection=>{
      const rows=await connection.execute('SELECT id FROM code WHERE id=? FOR UPDATE',[id]) as Row[];
      if(!rows.length)throw new NotFoundException('Registro no encontrado');
      await connection.execute('DELETE FROM code WHERE id=?',[id]);
    });return {ok:true};}catch(error){return this.fail(error);}
  }
  static id(value:string){return positiveId(value);}
}
