import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pqrTransition} from '../src/pqr/pqr-policy.js';
const cases=JSON.parse(readFileSync('test/fixtures/pqr-php-transitions.json','utf8')) as
  {status:string;action:string;rider:boolean;text:boolean;ok:boolean;next:string;error:string}[];
test('PQR conserva las transiciones y errores del PHP develop',()=>{
  for(const c of cases)assert.deepEqual(pqrTransition(c.status,c.action,c.rider,c.text),
    {ok:c.ok,next:c.next,error:c.error}, c.status+'/'+c.action);
});
