import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { TINY_PNG } from './helpers/tiny-png.js';
import {
  activeGymOwner,
  applyMigrations,
  createGymPlatform,
  postMember,
  resetPlatform,
  signIn,
  type GymPlatform,
} from './helpers/gym-platform.js';

describe('workout and diet', () => {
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

  it('assigns a workout and a diet, records progress, and limits trainer feedback', async () => {
    const owner = await activeGymOwner(platform, 'workout-owner@gym.test');
    const plan = await platform.prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } });
    await platform.prisma.subscription.create({
      data: {
        gymId: owner.gymId,
        planId: plan.id,
        status: 'active',
        planName: plan.name,
        priceMonthlyPaise: 100,
        featureFlags: [],
        maxMembers: null,
        maxStaff: null,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    const exercise = await request(server())
      .post('/exercises')
      .set(as(owner.token))
      .send({ name: 'Bench press', category: 'chest', instructions: 'Control the bar.' })
      .expect(201);
    await request(server())
      .post(`/exercises/${exercise.body.id}/media`)
      .set(as(owner.token))
      .attach('media', TINY_PNG, { filename: 'bench.png', contentType: 'image/png' })
      .expect(200);
    const chest = await request(server()).get('/exercises').query({ category: 'chest' }).set(as(owner.token)).expect(200);
    expect(chest.body.exercises[0].hasMedia).toBe(true);

    const workout = await request(server())
      .post('/workout-templates')
      .set(as(owner.token))
      .send({
        name: 'Push day',
        items: [{ exerciseId: exercise.body.id, sets: 4, reps: 8, restSeconds: 90 }],
      })
      .expect(201);
    const diet = await request(server())
      .post('/diet-templates')
      .set(as(owner.token))
      .send({
        name: 'Maintain',
        items: [{ meal: 'breakfast', name: 'Eggs', portion: '3 eggs' }],
      })
      .expect(201);
    const member = await postMember(server(), owner.token, { fullName: 'Asha Rao', contact: '555-0100' }).expect(201);
    const assigned = await request(server())
      .put(`/members/${member.body.id}/workout`)
      .set(as(owner.token))
      .send({ templateId: workout.body.id, weekdays: [1, 3, 5] })
      .expect(200);
    expect(assigned.body.template.exercises[0].name).toBe('Bench press');
    await request(server())
      .put(`/members/${member.body.id}/diet`)
      .set(as(owner.token))
      .send({ templateId: diet.body.id })
      .expect(200);
    await request(server())
      .post(`/members/${member.body.id}/progress`)
      .set(as(owner.token))
      .send({ recordedOn: '2026-11-29', weightGrams: 72000, note: 'Morning' })
      .expect(200);
    const note = await request(server())
      .post(`/members/${member.body.id}/feedback`)
      .set(as(owner.token))
      .send({ body: 'Add a longer warm-up.' })
      .expect(201);
    expect(note.body.authorName).toBe('Gym owner');

    await request(server())
      .post('/staff')
      .set(as(owner.token))
      .send({
        email: 'coach@gym.test',
        password: 'staff-password',
        fullName: 'Ria Sen',
        title: 'trainer',
        template: 'Owner',
      })
      .expect(201);
    const coach = await signIn(platform.app, 'coach@gym.test', 'staff-password');
    await request(server())
      .post(`/members/${member.body.id}/feedback`)
      .set(as(coach))
      .send({ body: 'Not my member' })
      .expect(409);
  }, 60_000);
});
