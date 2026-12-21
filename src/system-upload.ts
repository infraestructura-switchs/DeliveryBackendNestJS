import { BadRequestException } from '@nestjs/common';
import { FileInterceptor, FileFieldsInterceptor } from '@nestjs/platform-express';
export const imageUpload=FileInterceptor('image',{limits:{fileSize:2*1024*1024,files:1,fields:1,fieldSize:100*1024}});
export const settingsUpload=FileFieldsInterceptor([{name:'logo',maxCount:1},{name:'favicon',maxCount:1}],
  {limits:{fileSize:2*1024*1024,files:2,fields:1,fieldSize:100*1024}});
export function uploadPayload(body:unknown):unknown{
  if(!body||typeof body!=='object'||Array.isArray(body))throw new BadRequestException();
  const b=body as Record<string,unknown>;
  if(!Object.hasOwn(b,'payload'))return body;
  if(Object.keys(b).length!==1||typeof b.payload!=='string')throw new BadRequestException();
  try{return JSON.parse(b.payload) as unknown;}catch{throw new BadRequestException();}
}
