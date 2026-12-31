import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { actionUses } from '../db/schema/index.ts';
import type { Member } from './access.ts';
import { deriveKey, hmac, safeEqual, sha256 } from './crypto.ts';
import type { Ctx } from './ctx.ts';
import { AppError } from './errors.ts';
import { isOpenButton } from './gate.ts';
import type { Text } from './i18n.ts';
import type { DeviceCaller } from './identity.ts';
import { Id, Time } from './shapes.ts';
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
/** The same for what belongs to a person and not to one of their families, for example a new sign-in. */
// oxlint-disable-next-line typescript/no-empty-object-type -- filled by declaration merging
export interface PersonActionPayloads {}
export type PersonActionName = keyof PersonActionPayloads;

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
export interface PersonActionCall<A extends PersonActionName> {
  userId: string;
  payload: PersonActionPayloads[A];
  at: Date;
  deviceId: string;
}
/**
 * Whether a press has counted, from buttons that can be pressed too early, too late or by two people. Whoever hears
 * nothing presses again, and with a medicine that can be a second tablet.
 */
export const Outcome = z.object({
  counted: z.boolean(),
  /** Only when it has not. */
  reason: z.enum(['tooEarly', 'tooLate', 'alreadyTaken', 'alreadySkipped', 'gone']).optional(),
  /** `tooEarly`: from when on it is asked for. */
  dueAt: Time.optional(),
  /** `alreadyTaken` and `alreadySkipped`: the answer that counts, and whose it is. */
  at: Time.optional(),
  by: Id.nullable().optional(),
});
export type Outcome = z.output<typeof Outcome>;

/** A sentence to show after the press, for example "Kaydedildi", and whether it has counted. */
export type ActionAnswer = { message?: Text | null; outcome?: Outcome } | void;
/** The same as the phone gets it. */
export type Pressed = { message?: string } & Partial<Outcome>;

export interface Actions {
  /** Runs in a transaction, and only once per press. */
  handle<A extends ActionName>(action: A, fn: (call: ActionCall<A>) => Promise<ActionAnswer>): void;
  handleForPerson<A extends PersonActionName>(
    action: A,
    fn: (call: PersonActionCall<A>) => Promise<ActionAnswer>,
  ): void;
  /**
   * The right to press this button, for one member and for a while. Goes into a notification or the summary. It ends
   * when they leave; only that of an SOS, or of what else goes on after that, works until it is over.
   */
  token<A extends ActionName>(memberId: string, action: A, payload: ActionPayloads[A], ttl: Duration): string;
  /** The same for a person, on any device they are signed in on. */
  personToken<A extends PersonActionName>(
    userId: string,
    action: A,
    payload: PersonActionPayloads[A],
    ttl: Duration,
  ): string;
  /** Somebody pressed. The same press once more gets the same answer. */
  press(device: DeviceCaller, press: { token: string; at: Date; input: string | null }): Promise<Pressed>;
}

const answerOf = (message: string | null, outcome: z.input<typeof Outcome> | null): Pressed => ({
  ...(message !== null && { message }),
  ...(outcome && Outcome.decode(outcome)),
});

/** Whom a button is for: a member, or a person whatever family they are in. */
type Holder = 'member' | 'person';
/** What is inside a token. A list and not an object, because a phone gets hundreds of them. */
type Body = [holder: Holder, id: string, action: string, payload: unknown, validUntilSec: number];
interface Button {
  holder: Holder;
  id: string;
  action: string;
  payload: never;
  validUntil: Date;
}

export function createActions(ctx: Ctx): Actions {
  const key = deriveKey(ctx.env.SECRET, 'action token');
  const forMember = new Map<string, (call: ActionCall<never>) => Promise<ActionAnswer>>();
  const forPerson = new Map<string, (call: PersonActionCall<never>) => Promise<ActionAnswer>>();
  const sign = (body: string) => hmac(key, body).slice(0, 24);
  const expired = () => new AppError('gone', { text: { key: 'common.buttonExpired' } });

  const add = <F>(handlers: Map<string, F>, action: string, fn: F) => {
    if (handlers.has(action)) throw new Error(`The action ${action} already has a handler`);
    handlers.set(action, fn);
  };

  const write = (holder: Holder, id: string, action: string, payload: unknown, ttl: Duration): string => {
    const validUntil = Math.floor(plus(ctx.clock.now(), ttl).getTime() / 1000);
    const parts: Body = [holder, id, action, payload, validUntil];
    const body = Buffer.from(JSON.stringify(parts)).toString('base64url');
    return `${body}.${sign(body)}`;
  };
  const read = (token: string): Button => {
    const [body = '', signature = ''] = token.split('.');
    if (!safeEqual(signature, sign(body))) throw expired();
    const parts = JSON.parse(Buffer.from(body, 'base64url').toString()) as Body;
    const [holder, id, action, payload, validUntilSec] = parts;
    return { holder, id, action, payload: payload as never, validUntil: new Date(validUntilSec * 1000) };
  };

  /** The member a button was made for, if this person still is that member. */
  const holderOf = async (userId: string, memberId: string, action: string): Promise<Member | undefined> => {
    const isTheirs = (member: Member) => member.id === memberId;
    const active = (await ctx.access.memberships(userId)).find(isTheirs);
    if (active) return active;
    const isOfSos = action.startsWith('sos.');
    const left = isOfSos ? ctx.emergencies.stillIn(userId) : ctx.accounts.stillIn(userId, action);
    return (await left).find(isTheirs);
  };

  /** What the press has to do. Null when the button is not theirs, or no longer. */
  const prepare = async (
    { id: deviceId, userId }: DeviceCaller,
    { holder, id, action, payload }: Button,
    press: { token: string; at: Date; input: string | null },
  ): Promise<(() => Promise<ActionAnswer>) | null> => {
    if (holder === 'person') {
      const handler = forPerson.get(action);
      return handler && id === userId ? () => handler({ userId, payload, at: press.at, deviceId }) : null;
    }
    const handler = forMember.get(action);
    const me = await holderOf(userId, id, action);
    return handler && me ? () => handler({ me, payload, ...press, deviceId }) : null;
  };

  return {
    handle: (action, fn) => add(forMember, action, fn),
    handleForPerson: (action, fn) => add(forPerson, action, fn),
    token: (memberId, action, payload, ttl) => write('member', memberId, action, payload, ttl),
    personToken: (userId, action, payload, ttl) => write('person', userId, action, payload, ttl),

    async press(device, { token, at, input }) {
      const button = read(token);
      const now = ctx.clock.now();
      const pressedAt = earlier(at, now);
      const run = await prepare(device, button, { token, at: pressedAt, input });
      if (!run || pressedAt > button.validUntil) throw expired();
      if (!isOpenButton(button.action) && (await ctx.licence.isOff(device.userId))) {
        throw new AppError('licence_required');
      }
      const useKey = sha256(JSON.stringify([token, at, input]));

      return ctx.db.transaction(async (tx) => {
        const [first] = await tx
          .insert(actionUses)
          .values({ key: useKey, userId: device.userId, usedAt: now })
          .onConflictDoNothing()
          .returning({ key: actionUses.key });
        if (!first) {
          const [earlierUse] = await tx.select().from(actionUses).where(eq(actionUses.key, useKey));
          return answerOf(earlierUse?.message ?? null, earlierUse?.outcome ?? null);
        }
        const answer = await run();
        if (!answer) return {};
        const message = answer.message ? ctx.t(device, answer.message.key, answer.message.params) : null;
        const outcome = answer.outcome ? Outcome.encode(answer.outcome) : null;
        await tx.update(actionUses).set({ message, outcome }).where(eq(actionUses.key, useKey));
        return answerOf(message, outcome);
      });
    },
  };
}
