import test from 'node:test';
import assert from 'node:assert/strict';
import {AccessPolicy} from '../src/auth/access-policy.js';
import type {Role} from '../src/auth/auth.types.js';

test('cinco roles conservan permisos por operación y deniegan alcances desconocidos',()=>{
  const policy=new AccessPolicy();
  const expected:Record<string,number[]>={
    'catalog.read':[1,2],'catalog.create':[1],'catalog.update':[1],'catalog.taxonomy.create':[1,2],'catalog.taxonomy.update':[1,2],'catalog.taxonomy.delete':[1,2],'catalog.delete':[1],
    'coverage.read':[1,3],'coverage.create':[1,3],'coverage.update':[1,3],'coverage.delete':[1],
    'orders.read':[1,4],'orders.update':[1,4],'templates.read':[1],'templates.create':[1],
    'templates.update':[1],'templates.delete':[1],'finance.read':[1,4],'finance.validate':[1,4],
    'clients.read':[1,4],'clients.update':[1,4],'allies.read':[1,2],'allies.write':[1],
  };
  for(const [permission,allowed] of Object.entries(expected))for(const role of [1,2,3,4,5] as Role[]){
    const principal={id:1,role};
    assert.equal(policy.allows(principal,permission),allowed.includes(role),permission+' role '+role);
    assert.equal(policy.allows(principal,permission,{recordId:1}),false);
    assert.equal(policy.allows(principal,permission,{cityId:1}),false);
  }
  assert.equal(policy.allows(undefined,'catalog.read'),false);
  assert.equal(policy.allows({id:1,role:1},'unknown'),false);
});
