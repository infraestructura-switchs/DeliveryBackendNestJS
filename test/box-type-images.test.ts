import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBoxTypeImage,BOX_TYPE_IMAGE_LIMIT} from '../src/delivery-boxes/box-type-image.js';
import {boxTypeInput,DeliveryBoxesService} from '../src/delivery-boxes/delivery-boxes.service.js';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAIAAADZSiLoAAAAE0lEQVR4nGNUaHBgAAMmCIXCAgAY2ADmAHNSXgAAAABJRU5ErkJggg==','base64');
const webp=Buffer.from('UklGRjgAAABXRUJQVlA4ICwAAADwAQCdASoDAAMAAUAmJaACdLoB+AAETAAA/vPfZ/5Ka/xty1f/KVeCxub4AA==','base64');
test('tipos de caja validan contenido, extensión y límite de imágenes',()=>{
  const file=(buffer:Buffer,originalname:string)=>({buffer,originalname,size:buffer.length});
  assert.equal(validateBoxTypeImage(file(png,'a.png')),'png');
  assert.equal(validateBoxTypeImage(file(webp,'a.webp')),'webp');
  assert.throws(()=>validateBoxTypeImage(file(png,'a.jpg')));
  assert.throws(()=>validateBoxTypeImage(file(webp.subarray(0,-1),'a.webp')));
  assert.throws(()=>validateBoxTypeImage(file(Buffer.concat([png,Buffer.alloc(BOX_TYPE_IMAGE_LIMIT)]),'a.png')));
  assert.throws(()=>boxTypeInput({name:'Caja',status:'otro'}));
});

test('edición conserva, reemplaza y retira imágenes después de confirmar',async t=>{
  const old={...process.env};
  Object.assign(process.env,{NODE_ENV:'test',DB_HOST:'127.0.0.1',DB_PORT:'3337',DB_NAME:'delivery_test',
    DB_USER:'reader',DB_WRITE_USER:'writer',DB_WRITE_PASSWORD_FILE:'fixture'});
  t.after(()=>{for(const k of ['NODE_ENV','DB_HOST','DB_PORT','DB_NAME','DB_USER','DB_WRITE_USER','DB_WRITE_PASSWORD_FILE']){
    if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}});
  const ref='uploads/delivery_box/type-00000000-0000-4000-8000-000000000001.png';
  const next='uploads/delivery_box/type-00000000-0000-4000-8000-000000000002.png';
  let image: string|null=ref;const removed:string[]=[];
  const connection={execute:async(sql:string,args:unknown[])=>{
    if(sql.startsWith('SELECT delivery_box_type_id,image_path'))return [{image_path:image}];
    if(sql.startsWith('UPDATE delivery_box_type')){image=args[2] as string|null;return {affectedRows:1};}
    if(sql.startsWith('SELECT COUNT'))return [{n:0}];
    return {affectedRows:1};
  }};
  const service=new DeliveryBoxesService({} as never,{transaction:async(fn: (c:never)=>Promise<unknown>)=>fn(connection as never)} as never,
    {saveType:async()=>next,removeTypeImage:async(r:string)=>{removed.push(r);}} as never);
  const file={buffer:png,size:png.length,originalname:'a.png'};
  await service.updateType(1,{name:'Caja',status:'Inactivo'});
  assert.equal(image,ref);assert.deepEqual(removed,[]);
  await service.updateType(1,{name:'Caja',status:'Activo'},file);
  assert.equal(image,next);assert.deepEqual(removed,[ref]);
  await service.updateType(1,{name:'Caja',status:'Activo',removeImage:true});
  assert.equal(image,null);assert.deepEqual(removed,[ref,next]);
  await assert.rejects(service.updateType(1,{name:'Caja',removeImage:true},file));
});
