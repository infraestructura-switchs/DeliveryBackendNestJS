import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { validateImage } from '../src/catalog/image-validation.js';
import { safeReference } from '../src/catalog/catalog-media.js';
import { parseCsv } from '../src/catalog/csv.js';
import { catalogKind, validateCatalog } from '../src/catalog/catalog.service.js';
const fixtures:Record<string,string> = {"PNG": "iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAIAAADZSiLoAAAAE0lEQVR4nGNUaHBgAAMmCIXCAgAY2ADmAHNSXgAAAABJRU5ErkJggg==", "JPEG": "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAMDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDm6KKK4T5k/9k=", "GIF": "R0lGODdhAwADAIEAACCAQAAAAAAAAAAAACwAAAAAAwADAAAIBwABCBw4MCAAOw=="};
test('catalog validates existing fields and numeric flags',()=>{
  assert.throws(()=>catalogKind('unknown'),NotFoundException);
  assert.deepEqual(validateCatalog('categories',{catname:'Sintética'}),{catname:'Sintética'});
  assert.throws(()=>validateCatalog('categories',{catname:'Sintética',extra:1}),BadRequestException);
  assert.throws(()=>validateCatalog('timeslots',{mintime:'25:00',maxtime:'10:00'}),BadRequestException);
  const p={pname:'Sintético',sname:'S',allyid:'1',cid:'2',sid:'3',stock:'1',snoti:'0',status:'1',
    popular:'0',psdesc:'Descripción',pgms:'1',pprice:'12,50',discount:'-1'};
  assert.equal(validateCatalog('products',p).pprice,'12,50');
  assert.equal(validateCatalog('products',p).discount,-1);
  assert.throws(()=>validateCatalog('products',{...p,sid:'0'}),BadRequestException);
  assert.throws(()=>validateCatalog('products',{...p,status:'2'}),BadRequestException);
});
test('synthetic image formats reject corrupt and appended content',()=>{
  for(const [format,data] of Object.entries(fixtures)) {
    const buffer=Buffer.from(data,'base64'),originalname='fixture.'+format.toLowerCase();
    assert.equal(validateImage({buffer,originalname,size:buffer.length}),format==='JPEG'?'jpg':format.toLowerCase());
    const extra=Buffer.concat([buffer,Buffer.from('invalid')]);
    assert.throws(()=>validateImage({buffer:extra,originalname,size:extra.length}),BadRequestException);
    assert.throws(()=>validateImage({buffer,originalname:'fixture.php',size:buffer.length}),BadRequestException);
    assert.throws(()=>validateImage({buffer,originalname,size:buffer.length+1}),BadRequestException);
  }
  assert.equal(safeReference('cat/thump_abc.png'),'cat/thump_abc.png');
  for(const ref of ['../secret','cat/../secret.png','product/file.php','/cat/a.png'])
    assert.throws(()=>safeReference(ref),NotFoundException);
});
test('CSV preserves quoted fields and rejects malformed input',()=>{
  assert.deepEqual(parseCsv(Buffer.from('a,"b,c","d""e"\r\n')),[['a','b,c','d"e']]);
  assert.throws(()=>parseCsv(Buffer.from('"unterminated')),BadRequestException);
});
