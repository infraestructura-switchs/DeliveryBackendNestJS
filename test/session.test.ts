import { test } from 'node:test'
import assert from 'node:assert/strict'
import { digest, equalTokens, SessionStore } from '../src/auth/session-store.js'

test('sesiones opacas, independientes y revocables', () => {
  const store = new SessionStore()
  const first = store.create({ principal: { id: 1, role: 1 }, fingerprint: digest('synthetic') })
  const second = store.create({ principal: { id: 2, role: 3 }, fingerprint: digest('synthetic') })
  assert.notEqual(first.token, second.token)
  assert.notEqual(first.token, first.entry.csrf)
  assert.equal(store.get(first.token)?.principal.role, 1)
  store.revoke(first.token)
  assert.equal(store.get(first.token), undefined)
  assert.equal(store.get(second.token)?.principal.role, 3)
  assert.equal(store.get('invalid'), undefined)
  assert.equal(equalTokens('a', 'b'), false)
  assert.equal(equalTokens('a', 'a'), true)
})

test('la sesión vencida deja de ser válida', () => {
  const store = new SessionStore()
  const { token, entry } = store.create({ principal: { id: 1, role: 1 }, fingerprint: 'synthetic' })
  entry.expires = Date.now() - 1
  assert.equal(store.get(token), undefined)
})
