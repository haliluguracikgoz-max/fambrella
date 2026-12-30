import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';

/** Health data is stored only after the person said yes to exactly that. */

/* Stands in for `ctx.consents` until core has it, with the same names. */
type Kind = 'health';
type Listener = (userId: string, given: boolean) => Promise<void>;
interface Consents {
  has(userIds: string[], kind: Kind): Promise<Set<string>>;
  /** 409 with `details.consent`. The app asks first and never comes here; this is for everything else. */
  require(userId: string, kind: Kind): Promise<void>;
  set(userId: string, kind: Kind, answer: { version: string; given: boolean }): Promise<void>;
  /** In the same transaction. A no counts also when there never was a yes: others may have entered something. */
  onChange(kind: Kind, listener: Listener): void;
}

function createConsents(ctx: Ctx): Consents {
  const given = new Set<string>();
  const listeners: Listener[] = [];
  return {
    has: async (userIds) => new Set(userIds.filter((id) => given.has(id))),
    require: async (userId, kind) => {
      if (!given.has(userId)) throw new AppError('conflict', { details: { consent: kind } });
    },
    set: async (userId, _kind, { given: yes }) => {
      if (yes && given.has(userId)) return;
      if (yes) given.add(userId);
      else given.delete(userId);
      await ctx.db.transaction(async () => {
        for (const listener of listeners) await listener(userId, yes);
      });
    },
    onChange: (_kind, listener) => void listeners.push(listener),
  };
}

const all = new WeakMap<Ctx, Consents>();
export function consents(ctx: Ctx): Consents {
  const found = all.get(ctx) ?? createConsents(ctx);
  all.set(ctx, found);
  return found;
}
/* End of the stand-in. */

export const hasAgreed = async (ctx: Ctx, userId: string) =>
  (await consents(ctx).has([userId], 'health')).has(userId);

/** Somebody else entered something: the person's own phone asks, at most once a day. */
export async function askConsent(ctx: Ctx, person: Member, by: Member): Promise<void> {
  const data = { id: person.id, memberId: person.id };
  ctx.ws.toMembers([person.id], { type: 'health.changed', familyId: person.familyId, data });
  await ctx.notify({
    type: 'health.ask',
    familyId: person.familyId,
    to: [person.id],
    about: by.id,
    channel: 'meds',
    title: { key: 'health.askTitle', params: { name: by.displayName } },
    body: { key: 'health.askBody' },
    tag: 'consent:health',
    link: '/consent/health',
    data: {},
    once: `consent:health:${ctx.clock.now().toISOString().slice(0, 10)}`,
  });
}
