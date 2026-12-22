import { BadRequestException } from '@nestjs/common';
export function parseCsv(buffer:Buffer):string[][] {
  if(!buffer.length||buffer.length>2*1024*1024)throw new BadRequestException('CSV inválido');
  let text:string;
  try {text=new TextDecoder('utf-8',{fatal:true}).decode(buffer).replace(/^\uFEFF/,'');}
  catch {throw new BadRequestException('CSV inválido');}
  const rows:string[][]=[];let row:string[]=[],field='',quoted=false,afterQuote=false;
  for(let i=0;i<text.length;i++) {
    const ch=text[i]!;
    if(quoted) {
      if (ch === '\\' && (text[i + 1] === '\\' || text[i + 1] === '"')) {
        field += ch + text[i + 1];
        i++;
        continue;
      }
      if(ch==='"') {if(text[i+1]==='"'){field+='"';i++;}else {quoted=false;afterQuote=true;}}
      else field+=ch;
    } else if(ch==='"'&&!field&&!afterQuote)quoted=true;
    else if(ch===',') {row.push(field);field='';afterQuote=false;}
    else if(ch==='\n'||ch==='\r') {
      if(ch==='\r'&&text[i+1]==='\n')i++;
      // Ignore physical blank lines. Keep delimiter-only records so the
      // preview can reject the invalid row before committing any products.
      if(row.length || field || afterQuote) { row.push(field); rows.push(row); }
      row=[];field='';afterQuote=false;
    } else {
      if(afterQuote||ch==='"')throw new BadRequestException('CSV inválido');
      field+=ch;
    }
    if(rows.length>10000||row.length>100||field.length>65535)throw new BadRequestException('CSV inválido');
  }
  if(quoted)throw new BadRequestException('CSV inválido');
  if(field||row.length||afterQuote) {row.push(field);rows.push(row);}
  if(rows.length>10000)throw new BadRequestException('CSV inválido');
  return rows;
}
