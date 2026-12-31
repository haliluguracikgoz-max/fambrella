import { randomUUID } from 'node:crypto';
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  like,
  ne,
  not,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import { devices, envelopes as table, type EnvelopeRow, type Priority } from '../../db/schema/index.ts';
import { countAsReached } from '../alarms.ts';
import type { Ctx } from '../ctx.ts';
import { earlier } from '../time.ts';
import { Envelope, type Receipt } from './protocol.ts';

/** A message before it is addressed to a phone. */
export interface EnvelopeDraft {
  type: string;
  priority: Priority;
  expiresAt: Date;
  /** As a function when it differs from person to person: one call for all costs one round to the database. */
  data: Record<string, unknown> | ((userId: string) => Record<string, unknown>);
  notify?: Envelope['notify'];
  familyId?: string;
  /** The member who receives it. */
  memberId?: string;
  /** The member it is about. */
  subjectId?: string;
  /** Of several that still wait with the same key only the newest is delivered. The notification tag by default. */
  replaceKey?: string;
  /** Not for all devices of the person, but for this one, or for all but this one. */
  onlyDevice?: string | undefined;
  exceptDevice?: string | string[] | undefined;
}

/** Members who have left, or phones that were signed out. */
export type Whose = { memberIds: string[] } | { deviceIds: string[] };

/** An envelope as it goes over the wire: text that is already encoded. */
export interface Outgoing {
  id: string;
  deviceId: string;
  critical: boolean;
  /** Shows nothing, so it may go out while the person is in a silent SOS. */
  discreet: boolean;
  frame: string;
  /** The same without a sound. */
  muted: () => string;
}

type Row = Pick<EnvelopeRow, 'id' | 'deviceId' | 'type' | 'priority' | 'body'>;
const bodyOf = (row: Pick<EnvelopeRow, 'body'>) => row.body as z.input<typeof Envelope>;

/** What takes back a notification waits with this key, so of several only one does. */
export const cancelKey = (tag: string) => `cancel:${tag}`;

/** `docs/api/device.md`, "During a silent SOS". */
const DISCREET = ['config.changed', 'live.start', 'live.end', 'sos.reach', 'cancel'];
const isDiscreet = and(inArray(table.type, DISCREET), sql`${table.body} -> 'notify' = 'null'::jsonb`);
/** They end something on the phone of somebody else, or are the last word about a person. */
const OUTLIVE = ['sos.end', 'siren.stop', 'cancel', 'live.end', 'member.left'];
/**
 * Whoever was removed keeps their safety timer, and whoever they had chosen for it hears of it. Where it ends with their
 * leaving, the module takes this back itself.
 */
const EVEN_LEFT = ['timer.due', 'timer.alert', 'timer.over'];
/** All that still goes to a phone which was signed out while an SOS reports from it. */
const isForSos = (type: string) => DISCREET.includes(type) || type.startsWith('sos.');

/** It shows as always, and neither sounds nor vibrates: `docs/api/device.md`, "During a silent SOS". */
export function muted(body: z.input<typeof Envelope>): z.input<typeof Envelope> {
  const { notify, data } = body;
  return notify === null
    ? body
    : { ...body, notify: { ...notify, sound: 'none' }, data: { ...data, quiet: true } };
}

const frameOf = (envelope: unknown) => JSON.stringify({ type: 'envelope', envelope });
const outgoing = (row: Row): Outgoing => ({
  id: row.id,
  deviceId: row.deviceId,
  critical: row.priority === 'critical',
  discreet: DISCREET.includes(row.type) && bodyOf(row).notify === null,
  frame: frameOf(row.body),
  muted: () => frameOf(muted(bodyOf(row))),
});

type Receipted = Pick<EnvelopeRow, 'priority' | 'body' | 'shownAt' | 'ringingAt' | 'answeredAt'>;
/** `docs/api/device.md`, "Reached": whether what the phone confirmed so far means that somebody noticed. */
function hasReached(row: Receipted, isMain: boolean): boolean {
  if (row.answeredAt) return true;
  if (!isMain || bodyOf(row).data.quiet === true) return false;
  return (row.priority === 'critical' ? row.ringingAt : row.shownAt) !== null;
}

export const MAX_BYTES = 16 * 1024;

/** Storage of envelopes: what waits for which phone. */
export function createEnvelopes(ctx: Ctx) {
  const waitingFor = (deviceId: string) =>
    and(eq(table.deviceId, deviceId), isNull(table.deliveredAt), gt(table.expiresAt, ctx.clock.now()));

  return {
    /** Stores one envelope per phone. Must run in a transaction together with what caused it. */
    async store(userIds: string[], draft: EnvelopeDraft): Promise<{ added: Outgoing[]; replaced: string[] }> {
      if (userIds.length === 0) return { added: [], replaced: [] };
      const { onlyDevice, exceptDevice } = draft;
      const phones = await ctx.db
        .select({ id: devices.id, userId: devices.userId })
        .from(devices)
        .where(
          and(
            inArray(devices.userId, userIds),
            isNull(devices.revokedAt),
            isForSos(draft.type) ? undefined : isNull(devices.endingAt),
            onlyDevice === undefined ? undefined : eq(devices.id, onlyDevice),
            exceptDevice === undefined ? undefined : notInArray(devices.id, [exceptDevice].flat()),
          ),
        );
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
              // An emergency overtakes what waits. A "take it back" that came before it would then remove it.
              draft.priority === 'critical' ? [replaceKey, cancelKey(replaceKey)] : [replaceKey],
              or(ne(table.priority, 'critical'), sameSubject),
            );

      const rows = phones.map((phone) => {
        const id = randomUUID();
        const data = typeof draft.data === 'function' ? draft.data(phone.userId) : draft.data;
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
          data: JSON.parse(JSON.stringify(data)) as Record<string, unknown>,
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
      const size = Math.max(...rows.map(({ body }) => Buffer.byteLength(JSON.stringify(body))));
      if (size > MAX_BYTES) throw new Error(`An envelope of type ${draft.type} is too large: ${size} bytes`);
      await ctx.db.insert(table).values(rows);
      return { added: rows.map(outgoing), replaced: replaced.map(({ id }) => id) };
    },

    /** Forgets what is not confirmed yet and has one of these keys. Returns whose it was. */
    async drop(
      deviceIds: string[],
      replaceKeys: string[],
      only?: SQL,
    ): Promise<{ id: string; userId: string }[]> {
      if (deviceIds.length === 0) return [];
      return ctx.db
        .delete(table)
        .where(
          and(
            inArray(table.deviceId, deviceIds),
            inArray(table.replaceKey, replaceKeys),
            isNull(table.deliveredAt),
            only,
          ),
        )
        .returning({ id: table.id, userId: table.userId });
    },

    /** Drops what still waits, except what an SOS needs, and what goes on ringing for somebody who has left. */
    async forget(whose: Whose): Promise<{ id: string; deviceId: string }[]> {
      const ids = 'memberIds' in whose ? whose.memberIds : whose.deviceIds;
      if (ids.length === 0) return [];
      const theirs = inArray('memberIds' in whose ? table.memberId : table.deviceId, ids);
      const isOther = and(
        notInArray(table.type, DISCREET),
        not(like(table.type, 'sos.%')),
        'memberIds' in whose ? notInArray(table.type, EVEN_LEFT) : undefined,
      );
      return ctx.db
        .delete(table)
        .where(and(theirs, isNull(table.deliveredAt), isOther))
        .returning({ id: table.id, deviceId: table.deviceId });
    },

    /** What was said about these members goes with their account, also when it has arrived. */
    erase: (memberIds: string[]): Promise<{ id: string; deviceId: string }[]> =>
      ctx.db
        .delete(table)
        .where(and(inArray(table.subjectId, memberIds), notInArray(table.type, OUTLIVE)))
        .returning({ id: table.id, deviceId: table.deviceId }),

    /** Emergencies first, then in the order they were made. */
    async waiting(deviceId: string, limit: number, discreetOnly: boolean): Promise<Row[]> {
      return ctx.db
        .select({
          id: table.id,
          deviceId: table.deviceId,
          type: table.type,
          priority: table.priority,
          body: table.body,
        })
        .from(table)
        .where(and(waitingFor(deviceId), discreetOnly ? isDiscreet : undefined))
        .orderBy(sql`(${table.priority} = 'critical') desc`, asc(table.number))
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

    /** Notes what a phone confirmed, announces every state once, and who was reached by it. */
    confirm: (device: { id: string; userId: string }, receipts: Receipt[]): Promise<void> =>
      ctx.db.transaction(async (tx) => {
        const now = ctx.clock.now();
        const main = await ctx.phones.isMain(device);
        for (const { id, state, at } of receipts) {
          const when = earlier(at, now);
          const column = `${state}At` as const;
          const [row] = await tx
            .update(table)
            .set({
              deliveredAt: sql`coalesce(${table.deliveredAt}, ${when.toISOString()}::timestamptz)`,
              ...(state !== 'delivered' && { [column]: when }),
            })
            .where(and(eq(table.id, id), eq(table.deviceId, device.id), isNull(table[column])))
            .returning();
          if (!row) continue;
          const { type, userId, deviceId, familyId, memberId } = row;
          const { data, notify } = bodyOf(row);
          const tag = notify?.tag ?? null;
          const receipt = { envelopeId: id, type, tag, data, state, at: when, userId, deviceId, main };
          await ctx.bus.emit('link.receipt', { ...receipt, familyId, memberId });
          const isNews = hasReached(row, main) && !hasReached({ ...row, [column]: null }, main);
          if (isNews && tag && familyId && memberId) {
            await countAsReached(ctx, { tag, familyId, memberId, userId, type, data, at: when });
          }
        }
      }),
  };
}
export type Envelopes = ReturnType<typeof createEnvelopes>;
