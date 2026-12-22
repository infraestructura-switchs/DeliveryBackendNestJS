import { BadRequestException } from '@nestjs/common'
import { parseCsv } from './csv.js'

export const CSV_HEADERS = [
  'product name','product image','product_related_img','seller name','categoryid','subcategoryid',
  'small description','product range(join with $;)','product price (join with $;)',
  'in stock ? (yes=1 or no=0)','status (publish=1 or unpublish=0)','discount','popular? (yes=1 or no=0)',
]
type Option = Record<string, unknown>
type Options = { categories: Option[]; subcategories: Option[]; allies: Option[] }
export type CsvPreviewRow = { line: number; seller: string; matches: number; errors: string[] }
export type CsvProduct = {line:number;name:string;image:string;related:string;seller:string;allyId:number;
  category:number;subcategory:number;description:string;labels:string[];prices:string[];stock:number;status:number;discount:number;popular:number};

const key = (v: unknown) => String(v ?? '').trim()
// Historical spreadsheets can zero-pad integer IDs. Match the numeric SQL
// identity without accepting a sign, exponent, fraction or missing field.
const referenceId = (v: unknown) => /^\d+$/.test(key(v)) ? key(v).replace(/^0+(?=\d)/, '') : ''
const localImage = (v: string) => !v || (
  !v.includes('..') && !v.includes('\\') && !v.startsWith('/') &&
  /^[a-zA-Z0-9_-][a-zA-Z0-9_. /-]*\.(?:png|jpe?g|gif)$/i.test(v)
)
export function prepareCatalogCsv(buffer: Buffer, options: Options, existing: Option[]) {
  const parsed = parseCsv(buffer)
  const header = parsed.shift()
  if (!header || header.length !== CSV_HEADERS.length ||
      header.some((v,i) => key(v).toLowerCase() !== CSV_HEADERS[i])) {
    throw new BadRequestException('La plantilla debe conservar los 13 encabezados originales')
  }
  if (!parsed.length) throw new BadRequestException('El archivo no contiene productos')
  const names = new Set(existing.map(p=>key(p.pname).toLocaleLowerCase('es')))
  const products:CsvProduct[]=[];
  const rows: CsvPreviewRow[] = parsed.map((r,index)=>{
    const errors: string[] = []
    const seller = key(r[3])
    const allies = options.allies.filter(a=>key(a.name)===seller && seller!=='');
    const matches=allies.length;
    if (r.length !== 13) errors.push('La fila debe tener 13 columnas')
    if (!key(r[0])) errors.push('Falta el nombre del producto')
    else {
      const name=key(r[0]).toLocaleLowerCase('es')
      if (names.has(name)) errors.push('Posible producto duplicado')
      names.add(name)
    }
    if (!seller) errors.push('Falta el nombre del vendedor')
    else if (!matches) errors.push('No se encontró un aliado activo con ese nombre')
    else if (matches>1) errors.push('El nombre coincide con varios aliados activos')
    const category=referenceId(r[4]), subcategory=referenceId(r[5])
    if (!/^\d+$/.test(category) || !options.categories.some(c=>key(c.id)===category))
      errors.push('Categoría inexistente')
    if (!/^\d+$/.test(subcategory) || !options.subcategories.some(s=>key(s.id)===subcategory && key(s.cat_id)===category))
      errors.push('Subcategoría incompatible con la categoría')
    const labels=key(r[7]).split('$;').map(key), prices=key(r[8]).split('$;').map(key)
    if (labels.some(x=>!x) || prices.length!==labels.length ||
      prices.some(x=>!/^\d{1,10}(?:\.\d{1,2})?$/.test(x))) errors.push('Revisa las presentaciones y sus precios')
    if (![9,10,12].every(i=>['0','1'].includes(key(r[i])))) errors.push('Stock, estado y popularidad deben ser 0 o 1')
    if (!/^\d+$/.test(key(r[11])) || !Number.isSafeInteger(Number(r[11])) || Number(r[11])>100) errors.push('Descuento inválido')
    if (!localImage(key(r[1])) || key(r[2]).split(',').some(x=>!localImage(x.trim())))
      errors.push('Las imágenes deben usar referencias locales válidas')
    if(!errors.length)products.push({line:index+2,name:key(r[0]),image:key(r[1]),related:key(r[2]),seller,
      allyId:Number(allies[0]!.id),category:Number(category),subcategory:Number(subcategory),description:r[6]??'',labels,prices,
      stock:Number(r[9]),status:Number(r[10]),discount:Number(r[11]),popular:Number(r[12])});
    return {line:index+2,seller,matches,errors}
  })
  return {rows,products,blocked:rows.some(r=>r.errors.length>0)};
}
export function previewCatalogCsv(buffer:Buffer,options:Options,existing:Option[]) {
  const {rows,blocked}=prepareCatalogCsv(buffer,options,existing);
  return {rows,blocked};
}
