import { and, eq } from 'drizzle-orm';
import { actionUses, members } from '../db/schema/index.ts';
import type { Member } from './access.ts';
import { deriveKey, hmac, safeEqual, sha256 } from './crypto.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';
import type { Text } from './i18n.ts';
import type { DeviceCaller } from './identity.ts';
import { earlier, plus, type Duration } from './time.ts';

/**
 * Buttons that work without opening the app: in notifications, in the widget and on the watch. A module adds its own
 * in its folder:
 *
 *   declare module '../../core/actions.ts' {
 *     interface ActionPayloads { 'meds.taken': { doseId: string } }
 *   }
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- filled by declaration merging
export interface ActionPayloads {}
export type ActionName = keyof ActionPayloads;

export interface ActionCall<A extends ActionName> {
  /** The member the button was made for. */
  me: Member;
  payload: ActionPayloads[A];
  /** What the person typed, for a button with `input: 'text'`. */
  input: string | null;
  /** When it was pressed; the phone may have been offline since. */
  at: Date;
  /** The device it was pressed on. */
  deviceId: string;
  /** Of this button. What grew out of a press can take its id from it, see `help` in `docs/api/device.md`. */
  token: string;
}
/** A sentence to show after the press, for example "Kaydedildi". */
export type ActionAnswer = { message: Text } | void;

export interface Actions {
  /** Runs in a transaction, and only once per press. */
  handle<A extends ActionName>(action: A, fn: (call: ActionCall<A>) => Promise<ActionAnswer>): void;
  /** The right to press this button, for one member and for a while. Goes into a notification or the summary. */
  token<A extends ActionName>(memberId: string, action: A, payload: ActionPayloads[A], ttl: Duration): string;
  /** Somebody pressed. Returns the sentence to show. */
  press(
    device: DeviceCaller,
    press: { token: string; at: Date; input: string | null },
  ): Promise<string | null>;
}

type Body = [memberId: string, action: string, payload: unknown, validUntilSec: number];

export function createActions(ctx: Ctx): Actions {
  const key = deriveKey(ctx.env.SECRET, 'action token');
  const handlers = new Map<string, (call: ActionCall<never>) => Promise<ActionAnswer>>();
  const sign = (body: string) => hmac(key, body).slice(0, 24);

  const read = (token: string): Body => {
    const [body = '', signature = ''] = token.split('.');
    if (!safeEqual(signature, sign(body)))
      throw new AppError('gone', { text: { key: 'common.buttonExpired' } });
    return JSON.parse(Buffer.from(body, 'base64url').toString()) as Body;
  };

  return {
    handle(action, fn) {
      if (handlers.has(action)) throw new Error(`The action ${action} already has a handler`);
      handlers.set(action, fn);
    },

    token(memberId, action, payload, ttl) {
      const validUntil = Math.floor(plus(ctx.clock.now(), ttl).getTime() / 1000);
      const body = Buffer.from(
        JSON.stringify([memberId, action, payload, validUntil] satisfies Body),
      ).toString('base64url');
      return `${body}.${sign(body)}`;
    },

    async press(device, { token, at, input }) {
      const [memberId, action, payload, validUntilSec] = read(token);
      const now = ctx.clock.now();
      const pressedAt = earlier(at, now);
      const [member] = await ctx.db
        .select({ familyId: members.familyId })
        .from(members)
        .where(
          and(eq(members.id, memberId), eq(members.userId, device.userId), eq(members.status, 'active')),
        );
      const handler = handlers.get(action);
      if (!member || !handler || pressedAt.getTime() > validUntilSec * 1000) {
        throw new AppError('gone', { text: { key: 'common.buttonExpired' } });
      }
      const me = await ctx.access.member(member, memberId);
      const useKey = sha256(JSON.stringify([token, at, input]));

      return ctx.db.transaction(async (tx) => {
        const [first] = await tx
          .insert(actionUses)
          .values({ key: useKey, userId: device.userId, usedAt: now })
          .onConflictDoNothing()
          .returning({ key: actionUses.key });
        if (!first) {
          const [earlierUse] = await tx.select().from(actionUses).where(eq(actionUses.key, useKey));
          return earlierUse?.message ?? null;
        }
        const press = { input, at: pressedAt, deviceId: device.id, token };
        const answer = await handler({ me, payload: payload as never, ...press });
        if (!answer) return null;
        const message = ctx.t(device, answer.message.key, answer.message.params);
        await tx.update(actionUses).set({ message }).where(eq(actionUses.key, useKey));
        return message;
      });
    },
  };
}
