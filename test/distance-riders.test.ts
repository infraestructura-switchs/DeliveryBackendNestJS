import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { OrdersService, coordGpsToKm } from '../src/orders/orders.service.js';
import { ORDER_QUERIES } from '../src/orders/order-queries.js';

test('distancia usa la fórmula PHP Haversine y la constante terrestre de 6371 km', () => {
  assert.equal(coordGpsToKm(0, 0, 0, 0), 0);
  assert.ok(Math.abs(coordGpsToKm(0, 0, 0, 1) - 111.1949266) < 0.0001);
});

test('orden con GPS calcula distancias, cuenta pedidos activos y ordena de menor a mayor', async () => {
  const db = { select: async (query: string) => {
    if (query === ORDER_QUERIES.distanceOrder) return [{ id: 3, oid: 'ORDEN SINTÉTICA', address: 'Sector sintético', latitude: '0.001', longitude: '0.001' }];
    if (query === ORDER_QUERIES.distanceRiders) return [
      { id: 2, name: 'Repartidor lejano sintético', mobile: '0002', latitude: '1', longitude: '0', active_orders: 1 },
      { id: 1, name: 'Repartidor cercano sintético', mobile: '0001', latitude: '0.01', longitude: '0', active_orders: '2' },
    ];
    throw new Error('Query inesperada');
  } } as never;
  const result = await new OrdersService(db, {} as never).riderDistances({ oid: '3', address: '', city: '', latitudDestino: '', longitudDestino: '', search_riders: true });
  assert.equal(result.status, 'ready');
  assert.equal(result.info, 'ORDEN SINTÉTICA — Sector sintético');
  assert.deepEqual(result.ranked.map(rider => rider.id), [1, 2]);
  assert.equal(result.ranked[0]!.active_orders, 2);
});

test('geocodificación de direcciones permanece sin llamada externa y coordenadas manuales funcionan', async () => {
  const calls: string[] = [];
  const db = { select: async (query: string) => {
    calls.push(query);
    if (query === ORDER_QUERIES.distanceOrder) return [{ id: 9, oid: 'SIN GPS', address: '', latitude: '0', longitude: '0' }];
    if (query === ORDER_QUERIES.distanceRiders) return [{ id: 1, name: 'Repartidor sintético', mobile: '', latitude: '0', longitude: '0.1', active_orders: 0 }];
    throw new Error('Query inesperada');
  } } as never;
  const service = new OrdersService(db, {} as never);
  const pending = await service.riderDistances({ oid: '0', address: 'Dirección sintética', city: 'Tuluá', latitudDestino: '', longitudDestino: '', search_riders: true });
  assert.equal(pending.status, 'geocoding-pending');
  assert.deepEqual(calls, []);
  const manual = await service.riderDistances({ oid: '9', address: '', city: '', latitudDestino: '0', longitudDestino: '0', search_riders: true });
  assert.equal(manual.status, 'ready');
  assert.equal(manual.warning, 'order-no-gps');
  assert.deepEqual(calls, [ORDER_QUERIES.distanceOrder, ORDER_QUERIES.distanceRiders]);
  await assert.rejects(service.riderDistances({ oid: '0', address: '', city: '', latitudDestino: 'bad', longitudDestino: '0', search_riders: true }), BadRequestException);
});
