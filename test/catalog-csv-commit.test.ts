import test from 'node:test';
import assert from 'node:assert/strict';
import {CSV_HEADERS,prepareCatalogCsv} from '../src/catalog/csv-preview.js';
import {CatalogService} from '../src/catalog/catalog.service.js';

const options={categories:[{id:1,name:'Categoría'}],subcategories:[{id:2,cat_id:1,name:'Subcategoría'}],allies:[{id:3,name:'Aliado sintético'}]};
const row=['Producto sintético','','','Aliado sintético','1','2','Descripción','Unidad$;Caja','10.25$;20','1','1','5','0'];
const csv=(rows:string[][])=>Buffer.from([CSV_HEADERS,...rows].map(r=>r.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\r\n'));

test('CSV resuelve relaciones únicas y conserva precios sin inventar existencias',()=>{
  const plan=prepareCatalogCsv(csv([row]),options,[]);
  assert.equal(plan.blocked,false);
  assert.equal(plan.products[0]?.allyId,3);
  assert.deepEqual(plan.products[0]?.prices,['10.25','20']);
  assert.deepEqual(plan.products[0]?.labels,['Unidad','Caja']);
});
test('CSV histórico conserva referencias numéricas con ceros iniciales, comillas y BOM',()=>{
  const input=[...row];
  input[4]='0001';
  input[5]='002';
  input[6]='Descripción, con "comillas"\ny otra línea';
  const plan=prepareCatalogCsv(Buffer.concat([Buffer.from('\uFEFF'),csv([input])]),options,[]);
  assert.equal(plan.blocked,false);
  assert.equal(plan.products[0]?.category,1);
  assert.equal(plan.products[0]?.subcategory,2);
  assert.equal(plan.products[0]?.description,input[6]);
});
test('CSV rechaza filas vacías delimitadas y formatos incompatibles antes de guardar',()=>{
  const data=csv([row]);
  for(const suffix of ['\r\n,,,,,,,,,,,,\r\n','\r\n""\r\n']){
    assert.equal(prepareCatalogCsv(Buffer.concat([data,Buffer.from(suffix)]),options,[]).blocked,true);
  }
  assert.equal(prepareCatalogCsv(Buffer.concat([data,Buffer.from('\r\n\r\n')]),options,[]).blocked,false);
  assert.throws(()=>prepareCatalogCsv(Buffer.from(CSV_HEADERS.join(';')+'\n'),options,[]));
  assert.throws(()=>prepareCatalogCsv(Buffer.concat([data,Buffer.from([0xff])]),options,[]));
  assert.throws(()=>prepareCatalogCsv(Buffer.from(['incorrect',...CSV_HEADERS.slice(1)].join(',')),options,[]));
});
test('CSV rechaza nombres ambiguos, ausentes, duplicados y relaciones inválidas',()=>{
  assert.equal(prepareCatalogCsv(csv([row]),{...options,allies:[...options.allies,{id:4,name:row[3]}]},[]).blocked,true);
  assert.equal(prepareCatalogCsv(csv([row]),{...options,allies:[]},[]).blocked,true);
  assert.equal(prepareCatalogCsv(csv([row,row]),options,[]).blocked,true);
  assert.equal(prepareCatalogCsv(csv([[...row.slice(0,5),'99',...row.slice(6)]]),options,[]).blocked,true);
  assert.equal(prepareCatalogCsv(csv([[...row.slice(0,8),'bad',...row.slice(9)]]),options,[]).blocked,true);
});
test('confirmación revalida en la transacción antes de escribir',async()=>{
  const previous={...process.env};
  Object.assign(process.env,{NODE_ENV:'test',CATALOG_WRITES_ENABLED:'true',DB_HOST:'127.0.0.1',DB_PORT:'3337',DB_NAME:'delivery_test',DB_USER:'reader',DB_WRITE_USER:'writer',DB_WRITE_PASSWORD_FILE:'fixture'});
  const writes:string[]=[];
  const writer={transaction:async(fn:(c:unknown)=>Promise<unknown>)=>fn({execute:async(sql:string)=>{
    if(sql.includes('FROM category'))return options.categories;
    if(sql.includes('FROM subcategory'))return options.subcategories;
    if(sql.includes('FROM ally'))return options.allies;
    if(sql.includes('FROM product ORDER'))return [];
    writes.push(sql);return {insertId:7};
  }})};
  try{
    const service=new CatalogService({} as never,writer as never,{} as never);
    await assert.rejects(service.commitCsv({originalname:'test.csv',buffer:csv([[...row.slice(0,3),'Ausente',...row.slice(4)]])} as never));
    assert.equal(writes.length,0);
    assert.deepEqual(await service.commitCsv({originalname:'test.csv',buffer:csv([row])} as never),{imported:1});
    assert.equal(writes.filter(s=>s.includes('INSERT INTO product_variant')).length,2);
    assert.equal(writes.filter(s=>s.includes('INSERT INTO product_discount')).length,1);
  }finally{for(const k of Object.keys(process.env))if(!(k in previous))delete process.env[k];Object.assign(process.env,previous);}
});
