import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { rateId, validateRate } from '../src/rates/city-rate.service.js';
import { AccessPolicy } from '../src/auth/access-policy.js';
import type { Principal } from '../src/auth/auth.types.js';

const valid = { baseValue: '123.45', additional: '1.123456', startDate: '2091-01-01',
  endDate: '2091-01-02', cityId: '1', status: 'Activo' };
test('precisión decimal y fechas conservan su representación', () => {
  assert.deepEqual(validateRate(valid), valid);
  assert.equal(validateRate({ ...valid, additional: '' }).additional, '0');
  assert.equal(validateRate({ ...valid, additional: null }).additional, '0');
  assert.equal(validateRate({ ...valid, baseValue: '0.00' }).baseValue, '0');
  assert.equal(validateRate({ ...valid, startDate: valid.endDate }).startDate, valid.endDate);
  for (const baseValue of ['99999999.99', '.01', '1e-2', '1.2300'])
    assert.equal(validateRate({ ...valid, baseValue }).baseValue, baseValue);
  const maximum = '99999999999999.999999';
  assert.equal(validateRate({ ...valid, additional: maximum }).additional, maximum);
});
test('rechaza entradas fuera de los tipos y límites del esquema', () => {
  for (const patch of [{ baseValue: 'no' }, { baseValue: '-1' },
    { additional: '-0.01' }, { baseValue: '100000000' }, { additional: '100000000000000' },
    { baseValue: '123.456' }, { additional: '1.1234567' }, { baseValue: '1e90' },
    { baseValue: null }, { baseValue: '1e-3' }, { startDate: '2091-01-03' }, { baseValue: '' }, { additional: 'NaN' },
    { startDate: '2091-02-30' }, { cityId: '0' }, { status: 'otro' }, { extra: 1 }])
    assert.throws(() => validateRate({ ...valid, ...patch }), BadRequestException);
  assert.throws(() => rateId('9223372036854775808'), BadRequestException);
});
test('permisos de ruta y operación conservan la política PHP', () => {
  const policy = new AccessPolicy();
  const allowed = (role: Principal['role'], permission: string) => policy.allows({ id: 1, role }, permission);
  for (const role of [1, 2, 3, 4] as const) {
    assert.equal(allowed(role, 'cityRates.read'), role === 1 || role === 3);
    assert.equal(allowed(role, 'cityRates.create'), role === 1 || role === 3);
    assert.equal(allowed(role, 'cityRates.update'), role === 1 || role === 3);
    assert.equal(allowed(role, 'cityRates.delete'), role === 1);
    assert.equal(allowed(role, 'dashboard.read'), role === 1 || role === 4);
  }
});
