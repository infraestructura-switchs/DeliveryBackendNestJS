import { BadRequestException } from '@nestjs/common';
import { validateImage, type CatalogUpload } from '../catalog/image-validation.js';

export const BOX_TYPE_IMAGE_LIMIT=5*1024*1024;
const invalid=():never=>{throw new BadRequestException('Imagen inválida. Usa PNG, JPG o WebP de hasta 5 MB.');};
export function validateBoxTypeImage(file:CatalogUpload):'png'|'jpg'|'webp' {
  const b=file.buffer,ext=file.originalname.split('.').pop()?.toLowerCase();
  if(!b||b.length!==file.size||!b.length||b.length>BOX_TYPE_IMAGE_LIMIT)return invalid();
  if(ext==='png'||ext==='jpg'||ext==='jpeg') {
    const format=validateImage(file,BOX_TYPE_IMAGE_LIMIT);
    return format==='gif'?invalid():format;
  }
  if(ext!=='webp'||b.length<20||b.toString('ascii',0,4)!=='RIFF'||b.readUInt32LE(4)!==b.length-8||b.toString('ascii',8,12)!=='WEBP')return invalid();
  let p=12,images=0,extended=false;
  const dimensions=(w:number,h:number)=>{if(!w||!h||w>8192||h>8192||w*h>16_000_000)return invalid();};
  while(p+8<=b.length) {
    const tag=b.toString('ascii',p,p+4),size=b.readUInt32LE(p+4),start=p+8,end=start+size;
    if(end>b.length||end+(size%2)>b.length)return invalid();
    if(tag==='VP8X') {
      if(p!==12||size!==10||extended||(b[start]!&2))return invalid();
      extended=true;dimensions(1+b.readUIntLE(start+4,3),1+b.readUIntLE(start+7,3));
    } else if(tag==='VP8 ') {
      if(size<10||b.toString('hex',start+3,start+6)!=='9d012a')return invalid();
      dimensions(b.readUInt16LE(start+6)&0x3fff,b.readUInt16LE(start+8)&0x3fff);images++;
    } else if(tag==='VP8L') {
      if(size<5||b[start]!==0x2f)return invalid();
      const bits=b.readUInt32LE(start+1);
      if(bits>>>29)return invalid();
      dimensions((bits&0x3fff)+1,((bits>>>14)&0x3fff)+1);images++;
    } else if(tag==='ANIM'||tag==='ANMF')return invalid();
    p=end+(size%2);
  }
  if(p!==b.length||images!==1)return invalid();
  return 'webp';
}
