import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import {
  pageBody,
  parseOptionalDayRange,
  searchNeedle,
} from '../../shared/http/pagination/list-query.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { GymsService } from '../profile/gyms.service.js';
import { parseExpense, parseFinanceRange, unpaidGap, inRupees } from './finance-values.js';
import { reportedStatus } from '../memberships/membership-state.js';
import {
  decodeTransactionCursor,
  encodeTransactionCursor,
  parseTransactionFilters,
  type TransactionFilters,
  type TransactionKey,
  type TransactionKind,
} from './transaction-query.js';

const GYM_NOT_ACTIVE = 'Gym finance requires an active gym';
const PAYMENT_NOT_FOUND = 'Payment was not found';

@Injectable()
export class GymFinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gymsService: GymsService,
  ) {}

  async income(
    ownerId: string,
    query: { from?: string; to?: string; limit?: number; cursor?: string } = {},
  ) {
    const gymId = await this.requireActiveGym(ownerId);
    const range = parseOptionalDayRange(query.from, query.to);
    const rows = await this.prisma.membershipPayment.findMany({
      where: {
        gymId,
        ...(range ? { paidOn: { gte: range.start, lt: range.endExclusive } } : {}),
      },
      include: {
        member: { select: { fullName: true } },
        membership: { select: { productName: true } },
      },
      orderBy: [{ paidOn: 'desc' }, { id: 'desc' }],
    });
    return pageBody(
      'payments',
      rows.map(toIncome),
      query.limit,
      query.cursor,
      (row) => row.id,
    );
  }

  async listExpenses(
    ownerId: string,
    query: { from?: string; to?: string; limit?: number; cursor?: string } = {},
  ) {
    const gymId = await this.requireActiveGym(ownerId);
    const range = parseOptionalDayRange(query.from, query.to);
    const rows = await this.prisma.expense.findMany({
      where: {
        gymId,
        ...(range ? { paidOn: { gte: range.start, lt: range.endExclusive } } : {}),
      },
      orderBy: [{ paidOn: 'asc' }, { id: 'asc' }],
    });
    return pageBody(
      'expenses',
      rows.map(toExpense),
      query.limit,
      query.cursor,
      (row) => row.id,
    );
  }

  async transactions(
    ownerId: string,
    query: {
      kind?: string;
      method?: string;
      q?: string;
      sort?: string;
      from?: string;
      to?: string;
      limit?: number;
      cursor?: string;
    } = {},
  ) {
    const gymId = await this.requireActiveGym(ownerId);
    const filters = parseTransactionFilters(query);
    const after =
      query.cursor === undefined ? undefined : decodeTransactionCursor(query.cursor, filters);
    const statement = transactionsStatement(gymId, filters, after, query.limit);
    const rows = statement ? await this.prisma.$queryRaw<TransactionRow[]>(statement) : [];
    const hasMore = query.limit !== undefined && rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page.at(-1);
    return {
      transactions: page.map(toTransaction),
      nextCursor: hasMore && last ? encodeTransactionCursor(filters, keyOf(last)) : null,
    };
  }

  async createExpense(ownerId: string, body: object) {
    const input = parseExpense(body);
    const gymId = await this.requireActiveGym(ownerId);
    const row = await this.prisma.expense.create({
      data: { gymId, ...input },
    });
    return toExpense(row);
  }

  async outstanding(
    ownerId: string,
    query: { q?: string; limit?: number; cursor?: string } = {},
  ) {
    const gymId = await this.requireActiveGym(ownerId);
    const needle = searchNeedle(query.q);
    const now = new Date();
    const rows = await this.prisma.membershipPayment.findMany({
      where: { gymId },
      include: {
        member: {
          select: {
            fullName: true,
            membership: {
              select: {
                status: true,
                productName: true,
                currentPeriodStart: true,
                currentPeriodEnd: true,
                frozenAt: true,
              },
            },
          },
        },
      },
    });
    const byMember = new Map<
      string,
      {
        memberId: string;
        fullName: string;
        unpaidStored: number;
        productName: string | null;
        dueOn: string | null;
        membershipStatus: 'active' | 'expiringSoon' | 'frozen' | 'expired' | 'none';
      }
    >();
    for (const row of rows) {
      const gap = unpaidGap(row.listPricePaise, row.amountReceivedPaise);
      if (gap === 0) {
        continue;
      }
      if (needle && !row.member.fullName.toLowerCase().includes(needle)) {
        continue;
      }
      const current = byMember.get(row.memberId) ?? {
        memberId: row.memberId,
        fullName: row.member.fullName,
        unpaidStored: 0,
        ...membershipDetail(row.member.membership, now),
      };
      current.unpaidStored += gap;
      byMember.set(row.memberId, current);
    }
    const members = [...byMember.values()]
      .sort((a, b) => b.unpaidStored - a.unpaidStored || (a.memberId < b.memberId ? -1 : 1))
      .map(({ unpaidStored, ...member }) => ({
        ...member,
        unpaidAmount: inRupees(unpaidStored),
      }));
    return {
      total: inRupees(
        [...byMember.values()].reduce((sum, row) => sum + row.unpaidStored, 0),
      ),
      ...pageBody('members', members, query.limit, query.cursor, (row) => row.memberId),
    };
  }

  async ledger(ownerId: string, from: unknown, to: unknown) {
    const range = parseFinanceRange(from, to);
    const gymId = await this.requireActiveGym(ownerId);
    const payments = await this.prisma.membershipPayment.findMany({
      where: { gymId, paidOn: { gte: range.from, lt: range.toExclusive } },
      include: { member: { select: { fullName: true } } },
    });
    const expenses = await this.prisma.expense.findMany({
      where: { gymId, paidOn: { gte: range.from, lt: range.toExclusive } },
    });
    const lines = [
      ...payments.map((row) => ({
        id: row.id,
        kind: 'income' as const,
        paidOn: dayString(row.paidOn),
        amount: inRupees(row.amountReceivedPaise),
        stored: row.amountReceivedPaise,
        label: row.member.fullName,
      })),
      ...expenses.map((row) => ({
        id: row.id,
        kind: 'expense' as const,
        paidOn: dayString(row.paidOn),
        amount: inRupees(row.amountPaise),
        stored: row.amountPaise,
        label: row.category,
      })),
    ].sort((a, b) => {
      if (a.paidOn !== b.paidOn) {
        return a.paidOn < b.paidOn ? -1 : 1;
      }
      if (a.kind !== b.kind) {
        return a.kind === 'expense' ? -1 : 1;
      }
      return a.id < b.id ? -1 : 1;
    });
    let balanceStored = 0;
    return {
      entries: lines.map((line) => {
        balanceStored += line.kind === 'income' ? line.stored : -line.stored;
        return {
          id: line.id,
          kind: line.kind,
          paidOn: line.paidOn,
          amount: line.amount,
          label: line.label,
          balance: inRupees(balanceStored),
        };
      }),
    };
  }

  async invoice(ownerId: string, paymentId: string) {
    const payment = await this.paymentForGym(ownerId, paymentId);
    return {
      paymentId: payment.id,
      gymName: payment.gym.gymName ?? '',
      memberName: payment.member.fullName,
      productName: payment.membership.productName,
      listPrice: inRupees(payment.listPricePaise),
      amountReceived: inRupees(payment.amountReceivedPaise),
      paidOn: dayString(payment.paidOn),
      method: payment.method,
    };
  }

  async receipt(ownerId: string, paymentId: string) {
    const payment = await this.paymentForGym(ownerId, paymentId);
    return {
      paymentId: payment.id,
      gymName: payment.gym.gymName ?? '',
      memberName: payment.member.fullName,
      amountReceived: inRupees(payment.amountReceivedPaise),
      paidOn: dayString(payment.paidOn),
      method: payment.method,
    };
  }

  async gymReport(ownerId: string, from: unknown, to: unknown) {
    const range = parseFinanceRange(from, to);
    const gymId = await this.requireActiveGym(ownerId);
    const payments = await this.prisma.membershipPayment.findMany({
      where: { gymId, paidOn: { lte: new Date(`${range.toDay}T00:00:00.000Z`) } },
    });
    const expenses = await this.prisma.expense.findMany({
      where: { gymId, paidOn: { gte: range.from, lt: range.toExclusive } },
    });
    let incomeStored = 0;
    let outstandingStored = 0;
    for (const row of payments) {
      if (row.paidOn >= range.from) {
        incomeStored += row.amountReceivedPaise;
      }
      outstandingStored += unpaidGap(row.listPricePaise, row.amountReceivedPaise);
    }
    const expenseStored = expenses.reduce((sum, row) => sum + row.amountPaise, 0);
    return {
      income: inRupees(incomeStored),
      expense: inRupees(expenseStored),
      net: inRupees(incomeStored - expenseStored),
      outstanding: inRupees(outstandingStored),
    };
  }

  private async requireActiveGym(ownerId: string): Promise<string> {
    const gym = await this.gymsService.getMine(ownerId);
    if (gym.status !== 'active') {
      throw new ConflictException(GYM_NOT_ACTIVE);
    }
    return gym.id;
  }

  private async paymentForGym(ownerId: string, paymentId: string) {
    const gymId = await this.requireActiveGym(ownerId);
    if (!isUUID(paymentId)) {
      throw new NotFoundException(PAYMENT_NOT_FOUND);
    }
    const payment = await this.prisma.membershipPayment.findFirst({
      where: { id: paymentId, gymId },
      include: {
        member: { select: { fullName: true } },
        membership: { select: { productName: true } },
        gym: { select: { gymName: true } },
      },
    });
    if (!payment) {
      throw new NotFoundException(PAYMENT_NOT_FOUND);
    }
    return payment;
  }
}

function dayString(value: Date): string {
  return value.toISOString().slice(0, 10);
}

interface TransactionRow {
  kind: TransactionKind;
  id: string;
  paid_on: Date | string;
  created_at: Date;
  amount_paise: number;
  method: 'cash' | 'upi' | 'card' | null;
  member_id: string | null;
  member_name: string | null;
  product_name: string | null;
  action: 'assign' | 'renew' | 'switch' | null;
  list_price_paise: number | null;
  category: string | null;
  notes: string | null;
}

function transactionsStatement(
  gymId: string,
  filters: TransactionFilters,
  after: TransactionKey | undefined,
  limit: number | undefined,
): Prisma.Sql | undefined {
  const range = filters.range;
  const needle = filters.needle;
  const branches: Prisma.Sql[] = [];
  if (filters.kind !== 'expense') {
    branches.push(Prisma.sql`
      SELECT 'income'::text AS kind, p.id, p.paid_on, p.created_at,
        p.amount_received_paise AS amount_paise, p.method::text AS method,
        p.member_id, m.full_name AS member_name, ms.product_name,
        p.action::text AS action, p.list_price_paise,
        NULL::text AS category, NULL::text AS notes
      FROM membership_payments p
      JOIN members m ON m.id = p.member_id
      JOIN memberships ms ON ms.id = p.membership_id
      WHERE p.gym_id = ${gymId}::uuid
      ${range ? Prisma.sql`AND p.paid_on BETWEEN ${range.from}::date AND ${range.to}::date` : Prisma.empty}
      ${filters.method ? Prisma.sql`AND p.method::text = ${filters.method}` : Prisma.empty}
      ${needle
        ? Prisma.sql`AND (strpos(lower(m.full_name), ${needle}) > 0 OR strpos(lower(ms.product_name), ${needle}) > 0)`
        : Prisma.empty}`);
  }
  if (filters.kind !== 'income' && filters.method === undefined) {
    branches.push(Prisma.sql`
      SELECT 'expense'::text AS kind, e.id, e.paid_on, e.created_at,
        e.amount_paise, NULL::text AS method,
        NULL::uuid AS member_id, NULL::text AS member_name, NULL::text AS product_name,
        NULL::text AS action, NULL::int AS list_price_paise,
        e.category, e.notes
      FROM expenses e
      WHERE e.gym_id = ${gymId}::uuid
      ${range ? Prisma.sql`AND e.paid_on BETWEEN ${range.from}::date AND ${range.to}::date` : Prisma.empty}
      ${needle
        ? Prisma.sql`AND (strpos(lower(e.category), ${needle}) > 0 OR strpos(lower(coalesce(e.notes, '')), ${needle}) > 0)`
        : Prisma.empty}`);
  }
  if (branches.length === 0) {
    return undefined;
  }
  return Prisma.sql`
    SELECT * FROM (${Prisma.join(branches, ' UNION ALL ')}) t
    ${after ? Prisma.sql`WHERE ${afterKey(filters, after)}` : Prisma.empty}
    ORDER BY ${orderBy(filters)}
    ${limit !== undefined ? Prisma.sql`LIMIT ${limit + 1}` : Prisma.empty}`;
}

function orderBy(filters: TransactionFilters): Prisma.Sql {
  if (filters.sort === 'oldest') {
    return Prisma.sql`t.paid_on ASC, t.created_at ASC, t.id ASC, t.kind ASC`;
  }
  const newest = Prisma.sql`t.paid_on DESC, t.created_at DESC, t.id DESC, t.kind DESC`;
  return filters.sort === 'amount' ? Prisma.sql`t.amount_paise DESC, ${newest}` : newest;
}

function afterKey(filters: TransactionFilters, key: TransactionKey): Prisma.Sql {
  // Bind createdAt as a Date so it is serialized the way Prisma wrote the column; an ISO string with a zone is not.
  const position = Prisma.sql`${key.paidOn}::date, ${new Date(key.createdAt)}::timestamptz, ${key.id}::uuid, ${key.kind}::text`;
  if (filters.sort === 'oldest') {
    return Prisma.sql`(t.paid_on, t.created_at, t.id, t.kind) > (${position})`;
  }
  if (filters.sort === 'amount') {
    return Prisma.sql`(t.amount_paise, t.paid_on, t.created_at, t.id, t.kind) < (${key.amountPaise}::int, ${position})`;
  }
  return Prisma.sql`(t.paid_on, t.created_at, t.id, t.kind) < (${position})`;
}

function transactionDay(value: Date | string): string {
  return typeof value === 'string' ? value.slice(0, 10) : dayString(value);
}

function keyOf(row: TransactionRow): TransactionKey {
  return {
    paidOn: transactionDay(row.paid_on),
    createdAt: row.created_at.toISOString(),
    id: row.id,
    kind: row.kind,
    amountPaise: row.amount_paise,
  };
}

function toTransaction(row: TransactionRow) {
  return {
    id: row.id,
    kind: row.kind,
    paidOn: transactionDay(row.paid_on),
    createdAt: row.created_at.toISOString(),
    amount: inRupees(row.amount_paise),
    method: row.method,
    memberId: row.member_id,
    memberName: row.member_name,
    productName: row.product_name,
    action: row.action,
    listPrice: row.list_price_paise === null ? null : inRupees(row.list_price_paise),
    category: row.category,
    notes: row.notes,
  };
}

function membershipDetail(
  membership: {
    status: 'active' | 'frozen';
    productName: string;
    currentPeriodStart: Date;
    currentPeriodEnd: Date;
    frozenAt: Date | null;
  } | null,
  now: Date,
): {
  productName: string | null;
  dueOn: string | null;
  membershipStatus: 'active' | 'expiringSoon' | 'frozen' | 'expired' | 'none';
} {
  if (!membership) {
    return { productName: null, dueOn: null, membershipStatus: 'none' };
  }
  return {
    productName: membership.productName,
    dueOn: dayString(membership.currentPeriodEnd),
    membershipStatus: reportedStatus(membership, now),
  };
}

function toExpense(row: {
  id: string;
  category: string;
  amountPaise: number;
  paidOn: Date;
  notes: string | null;
  createdAt: Date;
}) {
  return {
    id: row.id,
    category: row.category,
    amount: inRupees(row.amountPaise),
    paidOn: dayString(row.paidOn),
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
  };
}

function toIncome(row: {
  id: string;
  memberId: string;
  action: string;
  listPricePaise: number;
  amountReceivedPaise: number;
  paidOn: Date;
  method: string;
  createdAt: Date;
  member: { fullName: string };
  membership: { productName: string };
}) {
  return {
    id: row.id,
    memberId: row.memberId,
    memberName: row.member.fullName,
    productName: row.membership.productName,
    action: row.action,
    listPrice: inRupees(row.listPricePaise),
    amountReceived: inRupees(row.amountReceivedPaise),
    paidOn: dayString(row.paidOn),
    method: row.method,
    createdAt: row.createdAt.toISOString(),
  };
}
