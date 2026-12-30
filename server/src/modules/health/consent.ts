import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';

/** Health data is stored only after the person said yes to exactly that. */

/* Stands in for `ctx.consents` until core has it. */
const store = new WeakMap<Ctx, Map<string, string>>();
const given = (ctx: Ctx) => {
  const found = store.get(ctx) ?? new Map<string, string>();
  store.set(ctx, found);
  return found;
};
type Listener = (userId: string, given: boolean) => Promise<void>;
const listeners = new WeakMap<Ctx, Listener[]>();

export async function setConsent(ctx: Ctx, userId: string, version: string, yes: boolean): Promise<void> {
  const before = given(ctx).has(userId);
  if (yes) given(ctx).set(userId, version);
  else given(ctx).delete(userId);
  if (before !== yes || !yes) for (const listener of listeners.get(ctx) ?? []) await listener(userId, yes);
}

export const onConsent = (ctx: Ctx, listener: Listener) =>
  listeners.set(ctx, [...(listeners.get(ctx) ?? []), listener]);

export const hasAgreed = async (ctx: Ctx, userId: string) => given(ctx).has(userId);

/** The members among these who agreed, by member id. */
export async function agreedAmong(ctx: Ctx, people: Member[]): Promise<Set<string>> {
  const agreed = new Set<string>();
  for (const person of people) if (await hasAgreed(ctx, person.userId)) agreed.add(person.id);
  return agreed;
}

/** The app asks first and never comes here; this is for everything else. */
export const consentNeeded = () => new AppError('conflict', { details: { consent: 'health' } });

/** Somebody else entered something: the person's own phone asks, at most once a day. */
export async function askConsent(ctx: Ctx, person: Member, by: Member): Promise<void> {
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
