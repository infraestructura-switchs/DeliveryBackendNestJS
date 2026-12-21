import test from 'node:test'
import assert from 'node:assert/strict'
import { CSV_HEADERS, previewCatalogCsv } from '../src/catalog/csv-preview.js'
import { isIsolatedManualLab } from '../src/config/isolated-manual-lab.js'
import { catalogWritesEnabled } from '../src/catalog/catalog.service.js'

const options = {
  categories:[{id:1,name:'Categoría'}],
  subcategories:[{id:2,cat_id:1,name:'Subcategoría'}],
  allies:[{id:3,name:'Vendedor'},{id:4,name:'Duplicado'},{id:5,name:'Duplicado'}],
}
const row = ['Producto','product/demo.png','','Vendedor','1','2','Descripción','Unidad$;Caja','10$;20','1','1','0','0']
const csv = (...rows:string[][]) => Buffer.from([CSV_HEADERS,...rows].map(r=>r.map(v=>'"'+v.replace(/"/g,'""')+'"').join(',')).join('\r\n'))

test('CSV conserva plantilla, precios múltiples y coincidencia inequívoca',()=>{
  const result=previewCatalogCsv(csv(row),options,[])
  assert.equal(result.blocked,false)
  assert.deepEqual(result.rows,[{line:2,seller:'Vendedor',matches:1,errors:[]}])
})
test('CSV informa nombres ambiguos, duplicados, relaciones y referencias externas',()=>{
  const result=previewCatalogCsv(csv(
    [...row.slice(0,3),'Duplicado','9','2',...row.slice(6,7),'Unidad$;Caja','10',...row.slice(9)],
    ['Producto','https://example.invalid/a.png',...row.slice(2)]
  ),options,[])
  assert.ok(result.rows[0]!.errors.length>=3)
  assert.ok(result.rows[1]!.errors.some(x=>x.includes('duplicado')))
  assert.ok(result.rows[1]!.errors.some(x=>x.includes('imágenes')))
  assert.throws(()=>previewCatalogCsv(Buffer.from('a,b\n1,2'),options,[]))
  assert.throws(()=>previewCatalogCsv(Buffer.from([0xff,0xfe]),options,[]))
})
test('solo el laboratorio explícito habilita escrituras locales',()=>{
  const env={NODE_ENV:'development',DELIVERY_MANUAL_LAB:'local-synthetic-v1',
    DB_HOST:'switches-delivery-local-db-1',DB_PORT:'3306',DB_NAME:'delivery_manual',
    DB_USER:'manual_read',DB_WRITE_USER:'manual_app',DB_PASSWORD_FILE:'/read',
    DB_WRITE_PASSWORD_FILE:'/write',CATALOG_WRITES_ENABLED:'true'}
  assert.equal(isIsolatedManualLab(env),true)
  assert.equal(catalogWritesEnabled(env),true)
  for(const change of [{DB_NAME:'delivery_local'},{DB_USER:'manual_app'},{DELIVERY_MANUAL_LAB:''},{DB_HOST:'other'}])
    assert.equal(catalogWritesEnabled({...env,...change}),false)
})
