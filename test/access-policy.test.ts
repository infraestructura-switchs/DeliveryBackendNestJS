import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AccessPolicy } from '../src/auth/access-policy.js'
import type { Role } from '../src/auth/auth.types.js'

test('soporte PQR tiene acceso acotado según develop', () => {
  const policy=new AccessPolicy()
  for (const role of [1,2,3,4,5] as Role[]) {
    const actor={id:1,role}
    assert.equal(policy.allows(actor,'pqr.read'),[1,4,5].includes(role))
    assert.equal(policy.allows(actor,'pqr.attend'),[1,4,5].includes(role))
    assert.equal(policy.allows(actor,'pqr.types'),role===1)
    assert.equal(policy.allows(actor,'orders.detail'),[1,4,5].includes(role))
    assert.equal(policy.allows(actor,'orders.update'),[1,4].includes(role))
    assert.equal(policy.allows(actor,'orders.read'),[1,4].includes(role))
  }
})

test('la política deniega permisos y ámbitos sin evidencia', () => {
  const policy = new AccessPolicy()
  for (const role of [1, 2, 3, 4] as Role[]) {
    const principal = { id: 1, role }
    assert.equal(policy.allows(principal, 'cityRates.read'), role === 1 || role === 3)
    assert.equal(policy.allows(principal, 'feedback.read'), role === 1)
    assert.equal(policy.allows(principal, 'countryCodes.read'), role === 1)
    assert.equal(policy.allows(principal, 'countryCodes.create'), role === 1)
    assert.equal(policy.allows(principal, 'countryCodes.update'), role === 1)
    assert.equal(policy.allows(principal, 'countryCodes.delete'), role === 1)
    assert.equal(policy.allows(principal, 'cityRates.write'), false)
    assert.equal(policy.allows(principal, 'cityRates.read', { cityId: 1 }), false)
    assert.equal(policy.allows(principal, 'cityRates.read', { recordId: 1 }), false)
  }
  assert.equal(policy.allows(undefined, 'cityRates.read'), false)
})
