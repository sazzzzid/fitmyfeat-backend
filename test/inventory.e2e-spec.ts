import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  activeGymOwner,
  applyMigrations,
  createGymPlatform,
  resetPlatform,
  type GymPlatform,
} from './helpers/gym-platform.js';

describe('inventory and equipment', () => {
  let platform: GymPlatform;

  const server = () => platform.app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    await applyMigrations();
    platform = await createGymPlatform();
  });

  beforeEach(async () => {
    await resetPlatform(platform);
  });

  afterAll(async () => {
    await platform.app.close();
  });

  it('tracks a treadmill, a low stock item, and a purchase', async () => {
    const owner = await activeGymOwner(platform, 'stock-owner@gym.test');
    const machine = await request(server())
      .post('/equipment')
      .set(as(owner.token))
      .send({ name: 'Treadmill', category: 'cardio', location: 'Floor' })
      .expect(201);
    const schedule = await request(server())
      .post(`/equipment/${machine.body.id}/schedules`)
      .set(as(owner.token))
      .send({ name: 'Belt check', everyDays: 30, nextDue: '2026-12-01' })
      .expect(201);
    await request(server()).post(`/maintenance-schedules/${schedule.body.id}/complete`).set(as(owner.token)).send({}).expect(200);
    const detail = await request(server()).get(`/equipment/${machine.body.id}`).set(as(owner.token)).expect(200);
    expect(detail.body.repairs).toHaveLength(1);
    const supplier = await request(server()).post('/suppliers').set(as(owner.token)).send({ name: 'Fit Supply' }).expect(201);
    const item = await request(server())
      .post('/inventory')
      .set(as(owner.token))
      .send({ name: 'Towels', sku: 'twl-1', onHand: 10, reorderAt: 5, supplierId: supplier.body.id })
      .expect(201);
    expect(item.body.sku).toBe('TWL-1');
    await request(server()).post(`/inventory/${item.body.id}/stock`).set(as(owner.token)).send({ delta: -6, note: 'Laundry' }).expect(200);
    const alerts = await request(server()).get('/inventory/alerts').set(as(owner.token)).expect(200);
    expect(alerts.body.alerts[0].onHand).toBe(4);
    await request(server()).post(`/inventory/${item.body.id}/stock`).set(as(owner.token)).send({ delta: -10, note: 'Too many' }).expect(409);
    const purchase = await request(server())
      .post('/purchases')
      .set(as(owner.token))
      .send({ supplierId: supplier.body.id, itemId: item.body.id, quantity: 10, amountPaise: 50000, purchasedOn: '2026-11-29' })
      .expect(201);
    expect(purchase.body.amountPaise).toBe(50000);
    const stored = await request(server()).get(`/inventory/${item.body.id}`).set(as(owner.token)).expect(200);
    expect(stored.body.onHand).toBe(14);
  }, 60_000);
});
