import { and, eq, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { Id } from '../../core/shapes.ts';
import {
  members,
  REPORT_KINDS,
  REPORT_REASONS,
  reports,
  users,
  type Reported,
} from '../../db/schema/index.ts';
import { findMessage } from '../chat/messages.ts';
import { tidy } from '../chat/shapes.ts';

export const NewReport = z.object({
  id: Id,
  kind: z.enum(REPORT_KINDS),
  /** The message, or the member whose photo or behaviour it is about. */
  targetId: Id,
  reason: z.enum(REPORT_REASONS),
  note: z.string().overwrite(tidy).max(1000).nullish(),
});
export type NewReport = z.output<typeof NewReport>;

const LIMIT = { max: 20, per: '24h' } as const;

/** Somebody this member knows from the family, also when they have left or closed their account meanwhile. */
async function findPerson(ctx: Ctx, me: Member, memberId: string) {
  const [person] = await ctx.db
    .select({
      userId: members.userId,
      name: members.displayName,
      leftAt: members.leftAt,
      photoId: users.photoId,
    })
    .from(members)
    .leftJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.id, memberId), eq(members.familyId, me.familyId), isNotNull(members.joinedAt)));
  if (!person || (person.leftAt && person.leftAt < me.joinedAt)) throw new AppError('not_found');
  return person;
}

/** What is reported, and who is behind it. Throws `not_found` for what the caller cannot see. */
async function look(ctx: Ctx, me: Member, { kind, targetId }: NewReport) {
  if (kind !== 'message') {
    const { userId, name, photoId } = await findPerson(ctx, me, targetId);
    if (kind !== 'photo') return { userId, about: name, fileId: null, content: {} };
    if (!photoId) throw new AppError('not_found');
    return { userId, about: name, fileId: photoId, content: { photoId } };
  }
  const { view, row } = await findMessage(ctx, me, targetId);
  const author = await findPerson(ctx, me, row.fromId);
  const message: Reported['message'] = {
    id: row.id,
    where: view.row.kind,
    at: row.sentAt.toISOString(),
    body: row.body,
    voiceMs: row.voiceMs,
    deletedAt: row.deletedAt?.toISOString() ?? null,
  };
  return { userId: author.userId, about: author.name, fileId: row.mediaId, content: { message } };
}

/**
 * Keeps what was reported as it is now, for us alone: whoever was reported may delete it, leave or close the account.
 * Nobody in the family is told, and nothing in the app shows it afterwards.
 */
export async function report(ctx: Ctx, me: Member, draft: NewReport): Promise<void> {
  const { id, kind, reason, note } = draft;
  const [known] = await ctx.db.select({ id: reports.id }).from(reports).where(eq(reports.id, id));
  if (known) return;
  ctx.limits.take('reports', me.userId, LIMIT);
  const { userId, about, fileId, content } = await look(ctx, me, draft);
  if (userId === me.userId) throw new AppError('invalid_request');
  const file = fileId ? await ctx.media.read(fileId, me.userId) : null;
  await ctx.db.transaction(async (tx) => {
    const [stored] = await tx
      .insert(reports)
      .values({
        id,
        kind,
        reason,
        note: note || null,
        reporterId: me.userId,
        userId,
        content: { by: me.displayName, about, ...content },
        file: file?.bytes ?? null,
        fileType: file?.mime ?? null,
        createdAt: ctx.clock.now(),
      })
      .onConflictDoNothing()
      .returning({ id: reports.id });
    if (!stored) return;
    const job = { kind: 'reports.mail', runAt: ctx.clock.now(), payload: { reportId: id } } as const;
    await ctx.jobs.schedule({ key: `report:${id}:mail`, ...job });
  });
}
