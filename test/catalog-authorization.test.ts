import test from 'node:test'
import assert from 'node:assert/strict'
import type { ExecutionContext } from '@nestjs/common'
import { AccessPolicy } from '../src/auth/access-policy.js'
import { CatalogWriteGuard } from '../src/catalog/catalog-write.guard.js'

test('catálogo separa productos, taxonomía e importación para los cinco roles', () => {
  const policy = new AccessPolicy()
  const guard = new CatalogWriteGuard(policy)
  for (const role of [1, 2, 3, 4, 5] as const) {
    const actor = { id: 1, role }
    assert.equal(policy.allows(actor, 'catalog.read'), role === 1 || role === 2)
    assert.equal(policy.allows(actor, 'allies.read'), role === 1 || role === 2)
    for (const permission of ['catalog.create', 'catalog.update', 'catalog.delete', 'timeslots.read', 'timeslots.create', 'timeslots.update', 'timeslots.delete']) {
      assert.equal(policy.allows(actor, permission), role === 1)
    }
    for (const method of ['POST', 'PUT', 'DELETE']) {
      for (const kind of ['products', 'categories', 'subcategories', 'timeslots', 'unknown']) {
        const context = { switchToHttp: () => ({ getRequest: () => ({ method, params: { kind }, principal: actor }) }) } as unknown as ExecutionContext
        const expected = kind === 'products' ? role === 1 :
          ['categories', 'subcategories'].includes(kind) && (role === 1 || role === 2)
        assert.equal(guard.canActivate(context), expected, role + ':' + method + ':' + kind)
      }
    }
  }
})
