export const ticketInclude = {
  gym: { select: { gymName: true } },
  assignee: { select: { email: true } },
  opener: { select: { email: true } },
  notes: { orderBy: { createdAt: 'asc' as const }, include: { author: { select: { email: true } } } },
};

type TicketRow = {
  id: string;
  gymId: string;
  subject: string;
  body: string;
  priority: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  gym: { gymName: string | null };
  assignee: { email: string } | null;
  opener: { email: string };
  notes: Array<{ id: string; body: string; createdAt: Date; author: { email: string } }>;
};

export function presentTicket(row: TicketRow) {
  return {
    id: row.id,
    gymId: row.gymId,
    gymName: row.gym.gymName,
    subject: row.subject,
    body: row.body,
    priority: row.priority,
    status: row.status,
    assigneeEmail: row.assignee?.email ?? null,
    openerEmail: row.opener.email,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    notes: row.notes.map((note) => ({
      id: note.id,
      body: note.body,
      createdAt: note.createdAt,
      authorEmail: note.author.email,
      internal: true,
    })),
  };
}

export function presentAnnouncement(row: {
  id: string;
  title: string;
  body: string;
  status: string;
  publishedAt: Date | null;
  createdAt: Date;
  actor: { email: string };
}) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    status: row.status,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    actorEmail: row.actor.email,
  };
}

export function presentNotice(row: {
  id: string;
  title: string;
  body: string;
  createdAt: Date;
  actor: { email: string };
}) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    createdAt: row.createdAt,
    actorEmail: row.actor.email,
    delivery: 'recorded' as const,
    sent: false,
  };
}

export function presentRelease(row: {
  id: string;
  version: string;
  title: string;
  body: string;
  status: string;
  publishedAt: Date | null;
  createdAt: Date;
  actor: { email: string };
}) {
  return {
    id: row.id,
    version: row.version,
    title: row.title,
    body: row.body,
    status: row.status,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    actorEmail: row.actor.email,
  };
}

export function presentArticle(row: {
  code: string;
  title: string;
  body: string;
  status: string;
  updatedAt: Date;
  actor: { email: string };
}) {
  return {
    code: row.code,
    title: row.title,
    body: row.body,
    status: row.status,
    updatedAt: row.updatedAt,
    actorEmail: row.actor.email,
  };
}

export function presentFeedback(row: {
  id: string;
  gymId: string;
  rating: number;
  comment: string;
  status: string;
  createdAt: Date;
  actor: { email: string };
  gym: { gymName: string | null };
}) {
  return {
    id: row.id,
    gymId: row.gymId,
    gymName: row.gym.gymName,
    rating: row.rating,
    comment: row.comment,
    status: row.status,
    createdAt: row.createdAt,
    actorEmail: row.actor.email,
  };
}

export function ticketWhere(query: { status?: string; priority?: string; gymId?: string }) {
  const where: { status?: string; priority?: string; gymId?: string } = {};
  if (query.status) {
    where.status = query.status;
  }
  if (query.priority) {
    where.priority = query.priority;
  }
  if (query.gymId) {
    where.gymId = query.gymId;
  }
  return where;
}
