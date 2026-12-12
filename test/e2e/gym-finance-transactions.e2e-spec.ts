import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  enableAllGymFeatures,
  activeGymOwner,
  adminToken,
  applyMigrations,
  createGymPlatform,
  postMember,
  resetPlatform,
  signIn,
  type GymPlatform,
} from '../helpers/gym-platform.js';

interface Transaction {
  id: string;
  kind: 'income' | 'expense';
  paidOn: string;
  createdAt: string;
  amount: number;
  method: 'cash' | 'upi' | 'card' | null;
  memberId: string | null;
  memberName: string | null;
  productName: string | null;
  action: 'assign' | 'renew' | 'switch' | null;
  listPrice: number | null;
  category: string | null;
  notes: string | null;
}

type Sort = 'newest' | 'oldest' | 'amount';

const TIE = new Date('2026-11-20T09:00:00.000Z');
const key = (row: Transaction) => `${row.kind}:${row.id}`;

function compare(sort: Sort) {
  const asc = (a: string | number, b: string | number) =>
    a < b ? -1 : a > b ? 1 : 0;
  return (a: Transaction, b: Transaction) => {
    const rest =
      sort === 'oldest'
        ? asc(a.paidOn, b.paidOn) ||
          asc(a.createdAt, b.createdAt) ||
          asc(a.id, b.id) ||
          asc(a.kind, b.kind)
        : asc(b.paidOn, a.paidOn) ||
          asc(b.createdAt, a.createdAt) ||
          asc(b.id, a.id) ||
          asc(b.kind, a.kind);
    return sort === 'amount' ? asc(b.amount, a.amount) || rest : rest;
  };
}

describe('GET /gym-finance/transactions', () => {
  let platform: GymPlatform;
  let owner: { token: string; gymId: string };
  let other: { token: string; gymId: string };

  const server = () => platform.app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const list = (
    token: string,
    query: Record<string, string | number | undefined> = {},
  ) =>
    request(server())
      .get('/gym-finance/transactions')
      .query(query)
      .set(as(token));

  async function every(
    token: string,
    query: Record<string, string | number>,
  ): Promise<Transaction[]> {
    const rows: Transaction[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 50; page += 1) {
      const response = await list(token, {
        ...query,
        ...(cursor ? { cursor } : {}),
      }).expect(200);
      rows.push(...(response.body.transactions as Transaction[]));
      cursor = response.body.nextCursor as string | null;
      if (cursor === null) {
        return rows;
      }
    }
    throw new Error('cursor never reached the end');
  }

  async function subscribe(token: string) {
    const admin = await adminToken(platform.app);
    const pending = await request(server())
      .post('/subscriptions/me/plan-request')
      .set(as(token))
      .send({ planCode: 'basic' })
      .expect(201);
    await request(server())
      .post(`/subscriptions/${pending.body.id}/mark-paid`)
      .set(as(admin))
      .expect(200);
  }

  async function memberWithMembership(
    token: string,
    fullName: string,
    product: { name: string; price: number },
    payment: { amountReceived: number; paidOn: string; method: string },
  ) {
    const created = await request(server())
      .post('/membership-products')
      .set(as(token))
      .send({ ...product, durationDays: 30 })
      .expect(201);
    const member = await postMember(server(), token, {
      fullName,
      contact: `${fullName}-contact`,
    }).expect(201);
    await request(server())
      .post(`/members/${member.body.id}/membership`)
      .set(as(token))
      .send({ productId: created.body.id, ...payment })
      .expect(201);
    return platform.prisma.membership.findUniqueOrThrow({
      where: { memberId: member.body.id as string },
    });
  }

  async function addPayment(
    membership: {
      id: string;
      memberId: string;
      gymId: string;
      productId: string;
    },
    values: {
      amount: number;
      paidOn: string;
      method: 'cash' | 'upi' | 'card';
      createdAt?: Date;
    },
  ) {
    await platform.prisma.membershipPayment.create({
      data: {
        membershipId: membership.id,
        memberId: membership.memberId,
        gymId: membership.gymId,
        productId: membership.productId,
        action: 'renew',
        listPricePaise: values.amount,
        amountReceivedPaise: values.amount,
        paidOn: new Date(`${values.paidOn}T00:00:00.000Z`),
        method: values.method,
        ...(values.createdAt ? { createdAt: values.createdAt } : {}),
      },
    });
  }

  async function addExpense(
    gymId: string,
    values: {
      category: string;
      amount: number;
      paidOn: string;
      notes?: string;
      createdAt?: Date;
    },
  ) {
    await platform.prisma.expense.create({
      data: {
        gymId,
        category: values.category,
        amountPaise: values.amount,
        paidOn: new Date(`${values.paidOn}T00:00:00.000Z`),
        notes: values.notes ?? null,
        ...(values.createdAt ? { createdAt: values.createdAt } : {}),
      },
    });
  }

  beforeAll(async () => {
    await applyMigrations();
    platform = await createGymPlatform();
  });

  beforeEach(async () => {
    await resetPlatform(platform);
    const admin = await adminToken(platform.app);
    await request(server())
      .patch('/plans/basic')
      .set(as(admin))
      .send({
        name: 'Basic',
        priceMonthlyPaise: 10_000,
        trialDays: 0,
        featureFlags: [],
        maxMembers: 10,
        maxStaff: 2,
        maxBranches: 1,
        isActive: true,
      })
      .expect(200);

    owner = await activeGymOwner(platform, 'ledger-owner@gym.test');
    await subscribe(owner.token);
    const asha = await memberWithMembership(
      owner.token,
      'Asha Rao',
      { name: 'Monthly', price: 10 },
      { amountReceived: 4, paidOn: '2026-11-10', method: 'cash' },
    );
    await memberWithMembership(
      owner.token,
      'Bob Iyer',
      { name: 'Quarterly', price: 27 },
      { amountReceived: 9, paidOn: '2026-11-30', method: 'card' },
    );
    await addPayment(asha, {
      amount: 700,
      paidOn: '2026-11-20',
      method: 'upi',
      createdAt: TIE,
    });
    await addPayment(asha, {
      amount: 700,
      paidOn: '2026-11-20',
      method: 'card',
      createdAt: TIE,
    });
    await addPayment(asha, {
      amount: 300,
      paidOn: '2026-11-01',
      method: 'cash',
    });
    await addExpense(owner.gymId, {
      category: 'Rent',
      amount: 500,
      paidOn: '2026-11-20',
      createdAt: TIE,
    });
    await addExpense(owner.gymId, {
      category: 'Power',
      amount: 700,
      paidOn: '2026-11-20',
      notes: 'Asha wing meter',
      createdAt: TIE,
    });
    await addExpense(owner.gymId, {
      category: 'Water',
      amount: 200,
      paidOn: '2026-10-31',
      notes: 'Monthly bill',
    });
    await addExpense(owner.gymId, {
      category: 'Rent',
      amount: 1000,
      paidOn: '2026-12-01',
    });

    other = await activeGymOwner(platform, 'other-owner@gym.test');
    await subscribe(other.token);
    await memberWithMembership(
      other.token,
      'Asha Other',
      { name: 'Monthly', price: 10 },
      { amountReceived: 9.99, paidOn: '2026-11-20', method: 'cash' },
    );
    await addExpense(other.gymId, {
      category: 'Rent',
      amount: 888,
      paidOn: '2026-11-20',
      notes: 'Asha',
    });
  });

  afterAll(async () => {
    await platform.app.close();
  });

  it('returns both kinds with the documented fields, newest first by default', async () => {
    const response = await list(owner.token).expect(200);
    const rows = response.body.transactions as Transaction[];
    expect(response.body.nextCursor).toBeNull();
    expect(rows).toHaveLength(9);
    expect(rows.map((row) => [row.paidOn, row.kind])).toEqual([
      ['2026-12-01', 'expense'],
      ['2026-11-30', 'income'],
      ...rows.slice(2, 6).map((row) => ['2026-11-20', row.kind]),
      ['2026-11-10', 'income'],
      ['2026-11-01', 'income'],
      ['2026-10-31', 'expense'],
    ]);
    const income = rows.find((row) => row.paidOn === '2026-11-30')!;
    expect(income).toEqual({
      id: expect.any(String),
      kind: 'income',
      paidOn: '2026-11-30',
      createdAt: expect.any(String),
      amount: 9,
      method: 'card',
      memberId: expect.any(String),
      memberName: 'Bob Iyer',
      productName: 'Quarterly',
      action: 'assign',
      listPrice: 27,
      category: null,
      notes: null,
    });
    const expense = rows.find((row) => row.paidOn === '2026-10-31')!;
    expect(expense).toEqual({
      id: expect.any(String),
      kind: 'expense',
      paidOn: '2026-10-31',
      createdAt: expect.any(String),
      amount: 2,
      method: null,
      memberId: null,
      memberName: null,
      productName: null,
      action: null,
      listPrice: null,
      category: 'Water',
      notes: 'Monthly bill',
    });
  });

  it('orders mixed rows totally for each sort, including rows that share paidOn and createdAt', async () => {
    for (const sort of ['newest', 'oldest', 'amount'] as const) {
      const rows = (await list(owner.token, { sort }).expect(200)).body
        .transactions as Transaction[];
      expect(rows.map(key)).toEqual([...rows].sort(compare(sort)).map(key));
    }
    const amount = (await list(owner.token, { sort: 'amount' }).expect(200))
      .body.transactions as Transaction[];
    expect(amount.map((row) => row.amount)).toEqual([
      10, 9, 7, 7, 7, 5, 4, 3, 2,
    ]);
    const tied = amount.filter((row) => row.amount === 7);
    expect(
      tied.every(
        (row) =>
          row.paidOn === '2026-11-20' && row.createdAt === TIE.toISOString(),
      ),
    ).toBe(true);
  });

  it('pages every matching row exactly once for each sort and page size', async () => {
    for (const sort of ['newest', 'oldest', 'amount'] as const) {
      const full = (
        (await list(owner.token, { sort }).expect(200)).body
          .transactions as Transaction[]
      ).map(key);
      for (const limit of [1, 2, 4]) {
        const paged = (await every(owner.token, { sort, limit })).map(key);
        expect(paged).toEqual(full);
        expect(new Set(paged).size).toBe(full.length);
      }
    }
  });

  it('applies kind, method, q, and the inclusive day range alone and together', async () => {
    const fetch = async (query: Record<string, string>) =>
      (await list(owner.token, query).expect(200)).body
        .transactions as Transaction[];

    const expenses = await fetch({ kind: 'expense' });
    expect(expenses).toHaveLength(4);
    expect(expenses.every((row) => row.kind === 'expense')).toBe(true);

    const incomes = await fetch({ kind: 'income' });
    expect(incomes).toHaveLength(5);
    expect(incomes.every((row) => row.kind === 'income')).toBe(true);

    const cash = await fetch({ method: 'cash' });
    expect(cash.map((row) => [row.kind, row.amount])).toEqual([
      ['income', 4],
      ['income', 3],
    ]);
    expect(await fetch({ method: 'upi', kind: 'expense' })).toEqual([]);

    const asha = await fetch({ q: '  ASHA ' });
    expect(
      asha.map((row) => `${row.kind}:${row.memberName ?? row.category}`).sort(),
    ).toEqual([
      'expense:Power',
      'income:Asha Rao',
      'income:Asha Rao',
      'income:Asha Rao',
      'income:Asha Rao',
    ]);
    const monthly = await fetch({ q: 'monthly' });
    expect(
      monthly
        .filter((row) => row.kind === 'expense')
        .map((row) => row.category),
    ).toEqual(['Water']);
    expect(monthly.filter((row) => row.kind === 'income')).toHaveLength(4);
    expect(await fetch({ q: '   ' })).toHaveLength(9);

    const day = await fetch({ from: '2026-11-20', to: '2026-11-20' });
    expect(day).toHaveLength(4);
    expect(day.every((row) => row.paidOn === '2026-11-20')).toBe(true);
    const edges = await fetch({ from: '2026-10-31', to: '2026-11-01' });
    expect(edges.map((row) => row.paidOn)).toEqual([
      '2026-11-01',
      '2026-10-31',
    ]);

    const combined = await fetch({
      kind: 'income',
      method: 'card',
      q: 'asha',
      from: '2026-11-20',
      to: '2026-11-30',
    });
    expect(
      combined.map((row) => [row.memberName, row.amount, row.paidOn]),
    ).toEqual([['Asha Rao', 7, '2026-11-20']]);
    const pagedCombined = await every(owner.token, {
      kind: 'income',
      q: 'asha',
      from: '2026-11-01',
      to: '2026-11-20',
      limit: 1,
    });
    expect(pagedCombined.map((row) => row.amount)).toEqual([7, 7, 4, 3]);
  });

  it('rejects a cursor reused with a different sort or filter', async () => {
    const first = await list(owner.token, { limit: 2, q: 'asha' }).expect(200);
    const cursor = first.body.nextCursor as string;
    expect(cursor).toEqual(expect.any(String));
    await list(owner.token, { limit: 2, q: 'asha', cursor }).expect(200);
    for (const changed of [
      { q: 'asha', sort: 'oldest' },
      { q: 'asha', kind: 'income' },
      { q: 'asha', method: 'cash' },
      { q: 'bob' },
      { q: 'asha', from: '2026-11-01', to: '2026-11-30' },
      {},
    ]) {
      await list(owner.token, { limit: 2, ...changed, cursor })
        .expect(400)
        .expect({ statusCode: 400, message: 'Invalid cursor' });
    }
    await list(owner.token, { limit: 2, cursor: 'garbage!' })
      .expect(400)
      .expect({ statusCode: 400, message: 'Invalid cursor' });
  });

  it('rejects bad query values with messages the client can show', async () => {
    for (const query of [
      { kind: 'refund' },
      { method: 'cheque' },
      { sort: 'largest' },
    ]) {
      await list(owner.token, query)
        .expect(400)
        .expect({ statusCode: 400, message: 'Finance filter is not valid' });
    }
    for (const query of [
      { limit: 0 },
      { limit: 101 },
      { from: '2026-11-31', to: '2026-12-01' },
      { from: '2026-11-02', to: '2026-11-01' },
      { from: '2026-11-01' },
    ]) {
      await list(owner.token, query)
        .expect(400)
        .expect({ statusCode: 400, message: 'Query is not valid' });
    }
  });

  it('keeps each gym to its own rows and follows the income access rules', async () => {
    const mine = (await list(owner.token).expect(200)).body
      .transactions as Transaction[];
    expect(mine.some((row) => row.amount === 9.99 || row.amount === 8.88)).toBe(
      false,
    );
    const theirs = (await list(other.token).expect(200)).body
      .transactions as Transaction[];
    expect(theirs.map((row) => `${row.kind}:${row.amount}`).sort()).toEqual([
      'expense:8.88',
      'income:9.99',
    ]);

    await request(server())
      .post('/staff')
      .set(as(owner.token))
      .send({
        email: 'ledger-staff@gym.test',
        password: 'staff-password',
        fullName: 'Ria Sen',
        title: 'accountant',
        template: 'Staff',
      })
      .expect(201);
    const staff = await signIn(
      platform.app,
      'ledger-staff@gym.test',
      'staff-password',
    );
    await list(staff).expect(403);
    await list(await adminToken(platform.app)).expect(403);
    await request(server()).get('/gym-finance/transactions').expect(401);

    await request(server())
      .post('/auth/register')
      .send({ email: 'idle@gym.test', password: 'owner-password' })
      .expect(201);
    const idle = await signIn(platform.app, 'idle@gym.test', 'owner-password');
    await list(idle)
      .expect(404)
      .expect({ statusCode: 404, message: 'Gym was not found' });
    const idleGym = await request(server())
      .post('/gyms')
      .set(as(idle))
      .expect(201);
    // Switches on, so the service's active-gym check is what answers.
    await enableAllGymFeatures(platform, idleGym.body.id as string);
    await list(idle).expect(409).expect({
      statusCode: 409,
      message: 'Gym finance requires an active gym',
    });
  });
});
