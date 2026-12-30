import { randomUUID } from 'node:crypto';
import { and, asc, eq, gt, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { devices, envelopes as table, type Priority } from '../../db/schema/index.ts';
import type { Ctx } from '../ctx.ts';
import { earlier } from '../time.ts';
import { Envelope, type Receipt } from './protocol.ts';

/** A message before it is addressed to a phone. */
export interface EnvelopeDraft {
  type: string;
  priority: Priority;
  expiresAt: Date;
  data: Record<string, unknown>;
  notify?: Envelope['notify'];
  familyId?: string;
  /** The member who receives it. */
  memberId?: string;
  /** The member it is about. */
  subjectId?: string;
  /** Of several that still wait with the same key only the newest is delivered. The notification tag by default. */
  replaceKey?: string;
}

/** An envelope as it goes over the wire: text that is already encoded. */
export interface Outgoing {
  id: string;
  deviceId: string;
  critical: boolean;
  frame: string;
}

type Row = Pick<typeof table.$inferSelect, 'id' | 'deviceId' | 'priority' | 'body'>;

const outgoing = (row: Row): Outgoing => ({
  id: row.id,
  deviceId: row.deviceId,
  critical: row.priority === 'critical',
  frame: JSON.stringify({ type: 'envelope', envelope: row.body }),
});

export const MAX_BYTES = 16 * 1024;

/** Storage of envelopes: what waits for which phone. */
export function createEnvelopes(ctx: Ctx) {
  const waitingFor = (deviceId: string) =>
    and(eq(table.deviceId, deviceId), isNull(table.deliveredAt), gt(table.expiresAt, ctx.clock.now()));

  return {
    /** Stores one envelope per phone. Must run in a transaction together with what caused it. */
    async store(userIds: string[], draft: EnvelopeDraft): Promise<{ added: Outgoing[]; replaced: string[] }> {
      if (userIds.length === 0) return { added: [], replaced: [] };
      const phones = await ctx.db
        .select({ id: devices.id, userId: devices.userId })
        .from(devices)
        .where(and(inArray(devices.userId, userIds), isNull(devices.revokedAt)));
      if (phones.length === 0) return { added: [], replaced: [] };

      const now = ctx.clock.now();
      const replaceKey = draft.replaceKey ?? draft.notify?.tag ?? null;
      // A waiting emergency makes way only for news about the same person, so two emergencies never become one.
      const sameSubject =
        draft.subjectId === undefined ? isNull(table.subjectId) : eq(table.subjectId, draft.subjectId);
      const replaced =
        replaceKey === null
          ? []
          : await this.drop(
              phones.map((phone) => phone.id),
              replaceKey,
              or(ne(table.priority, 'critical'), sameSubject),
            );

      const rows = phones.map((phone) => {
        const id = randomUUID();
        const body = z.encode(Envelope, {
          v: 1,
          id,
          type: draft.type,
          familyId: draft.familyId ?? null,
          memberId: draft.subjectId ?? null,
          at: now,
          expiresAt: draft.expiresAt,
          priority: draft.priority,
          notify: draft.notify ?? null,
          // Dates inside `data` become ISO text like everywhere else.
          data: JSON.parse(JSON.stringify(draft.data)) as Record<string, unknown>,
        });
        return {
          id,
          deviceId: phone.id,
          userId: phone.userId,
          familyId: draft.familyId ?? null,
          memberId: draft.memberId ?? null,
          subjectId: draft.subjectId ?? null,
          type: draft.type,
          replaceKey,
          priority: draft.priority,
          body,
          createdAt: now,
          expiresAt: draft.expiresAt,
        };
      });
      const size = Buffer.byteLength(JSON.stringify(rows[0]?.body));
      if (size > MAX_BYTES) throw new Error(`An envelope of type ${draft.type} is too large: ${size} bytes`);
      await ctx.db.insert(table).values(rows);
      return { added: rows.map(outgoing), replaced };
    },

    /** Forgets what still waits with this key. */
    async drop(deviceIds: string[], replaceKey: string, only?: SQL): Promise<string[]> {
      if (deviceIds.length === 0) return [];
      const rows = await ctx.db
        .delete(table)
        .where(
          and(
            inArray(table.deviceId, deviceIds),
            eq(table.replaceKey, replaceKey),
            isNull(table.deliveredAt),
            only,
          ),
        )
        .returning({ id: table.id });
      return rows.map((row) => row.id);
    },

    /** Emergencies first, then by time. */
    async waiting(deviceId: string, limit: number): Promise<Row[]> {
      return ctx.db
        .select({ id: table.id, deviceId: table.deviceId, priority: table.priority, body: table.body })
        .from(table)
        .where(waitingFor(deviceId))
        .orderBy(sql`(${table.priority} = 'critical') desc`, asc(table.createdAt), asc(table.id))
        .limit(limit);
    },

    outgoing,

    /** Whose phones already have a notification with this tag. */
    async delivered(memberIds: string[], tag: string): Promise<string[]> {
      const rows = await ctx.db
        .selectDistinct({ userId: table.userId })
        .from(table)
        .where(
          and(inArray(table.memberId, memberIds), eq(table.replaceKey, tag), isNotNull(table.deliveredAt)),
        );
      return rows.map((row) => row.userId);
    },

    /** Notes what a phone confirmed and announces every state once. */
    async confirm(device: { id: string; userId: string }, receipts: Receipt[]): Promise<void> {
      const now = ctx.clock.now();
      for (const { id, state, at } of receipts) {
        const when = earlier(at, now);
        const column = {
          delivered: table.deliveredAt,
          shown: table.shownAt,
          ringing: table.ringingAt,
          answered: table.answeredAt,
          failed: table.failedAt,
        }[state];
        const [row] = await ctx.db
          .update(table)
          .set({
            deliveredAt: sql`coalesce(${table.deliveredAt}, ${when.toISOString()}::timestamptz)`,
            ...(state !== 'delivered' && { [`${state}At`]: when }),
          })
          .where(and(eq(table.id, id), eq(table.deviceId, device.id), isNull(column)))
          .returning();
        if (!row) continue;
        await ctx.bus.emit('link.receipt', {
          envelopeId: row.id,
          type: row.type,
          data: (row.body as z.input<typeof Envelope>).data,
          state,
          at: when,
          userId: row.userId,
          deviceId: row.deviceId,
          familyId: row.familyId,
          memberId: row.memberId,
        });
      }
    },
  };
}
export type Envelopes = ReturnType<typeof createEnvelopes>;
