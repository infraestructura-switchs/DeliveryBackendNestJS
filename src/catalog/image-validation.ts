import { BadRequestException } from '@nestjs/common';
import { inflateSync } from 'node:zlib';

export type CatalogUpload = { originalname:string; size:number; buffer:Buffer };
export type CatalogFiles = Record<string, CatalogUpload[] | undefined>;
export type ImageFormat = 'jpg' | 'png' | 'gif';
const invalid = (): never => { throw new BadRequestException('Imagen inválida'); };
const MAX_PIXELS = 16_000_000;
function dimensions(w:number,h:number) {
  if (!w || !h || w*h > MAX_PIXELS || w>8192 || h>8192) invalid();
}
function crc32(b:Buffer) {
  let crc=0xffffffff;
  for (const n of b) { crc ^= n; for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0); }
  return (crc^0xffffffff)>>>0;
}
function png(b:Buffer) {
  let p=8, first=true, ended=false; const data:Buffer[]=[];
  while(p+12<=b.length) {
    const size=b.readUInt32BE(p), end=p+12+size;
    if(end>b.length) invalid();
    const type=b.toString('ascii',p+4,p+8), chunk=b.subarray(p+8,p+8+size);
    if(crc32(b.subarray(p+4,p+8+size))!==b.readUInt32BE(p+8+size)) invalid();
    if(first) {
      if(type!=='IHDR'||size!==13) invalid();
      dimensions(chunk.readUInt32BE(0),chunk.readUInt32BE(4)); first=false;
    }
    if(type==='IDAT') data.push(chunk);
    if(type==='IEND') { if(size!==0||end!==b.length) invalid(); ended=true; break; }
    p=end;
  }
  if(!ended||!data.length) invalid();
  try { if(!inflateSync(Buffer.concat(data),{maxOutputLength:64*1024*1024}).length) invalid(); } catch { invalid(); }
}
function jpeg(b:Buffer) {
  if(b.length<8||b[b.length-2]!==0xff||b[b.length-1]!==0xd9) invalid();
  let p=2, found=false, scan=false;
  while(p<b.length) {
    if(scan) {
      if(b[p++]!==0xff)continue;
      while(b[p]===0xff)p++;
      const marker=b[p];
      if(marker===0||marker!==undefined&&marker>=0xd0&&marker<=0xd7) {p++;continue;}
      p--;scan=false;
    }
    if(b[p++]!==0xff) invalid();
    while(b[p]===0xff)p++;
    const marker=b[p++]!;
    if(marker===0xd9) {if(!found||p!==b.length)invalid();return;}
    if(marker===0||marker===undefined) invalid();
    if(marker===0x01||(marker>=0xd0&&marker<=0xd7)) continue;
    if(p+2>b.length) invalid();
    const n=b.readUInt16BE(p); if(n<2||p+n>b.length) invalid();
    if(marker===0xda) {if(!found)invalid();scan=true;}
    if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
      if(n<8) invalid(); dimensions(b.readUInt16BE(p+5),b.readUInt16BE(p+3)); found=true;
    }
    p+=n;
  }
  invalid();
}
function gif(b:Buffer) {
  if(b.length<14||b[b.length-1]!==0x3b) invalid();
  dimensions(b.readUInt16LE(6),b.readUInt16LE(8));
  let p=13; if(b[10]!&0x80)p+=3*(1<<((b[10]!&7)+1));
  let frames=0;
  const blocks=()=>{while(p<b.length){const n=b[p++]!;if(!n)return;if(p+n>b.length)invalid();p+=n;}invalid();};
  while(p<b.length) {
    const tag=b[p++]!;
    if(tag===0x3b) { if(p!==b.length||!frames)invalid(); return; }
    if(tag===0x21) {p++;blocks();continue;}
    if(tag!==0x2c||p+9>b.length)invalid();
    dimensions(b.readUInt16LE(p+4),b.readUInt16LE(p+6));
    const flags=b[p+8]!;p+=9;if(flags&0x80)p+=3*(1<<((flags&7)+1));
    p++;blocks();if(++frames>100)invalid();
  }
  invalid();
}
export function validateImage(file:CatalogUpload,maxBytes=2*1024*1024):ImageFormat {
  const b=file.buffer;
  if(!b||!b.length||b.length>maxBytes||file.size!==b.length) return invalid();
  const ext=file.originalname.split('.').pop()?.toLowerCase();
  if(ext==='png'&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) {png(b);return 'png';}
  if((ext==='jpg'||ext==='jpeg')&&b[0]===0xff&&b[1]===0xd8) {jpeg(b);return 'jpg';}
  if(ext==='gif'&&['GIF87a','GIF89a'].includes(b.toString('ascii',0,6))) {gif(b);return 'gif';}
  return invalid();
}
