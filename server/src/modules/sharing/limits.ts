import { isAdmin, type Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text } from '../../core/i18n.ts';
import type { Shares } from '../../core/shares.ts';
import { mostCareful, settingAt, type Setting } from '../../core/sight.ts';
import { plus } from '../../core/time.ts';
import type { ShareMode } from '../../db/schema/index.ts';

declare module '../../core/notify.ts' {
  interface NotificationTypes {
    /** A child shows an admin less than before. */
    'share.limited': { memberId: string };
  }
}

type Settings = Awaited<ReturnType<Shares['settings']>>;

/** What is left for an admin, and until when. Null: for good. */
interface Limit {
  mode: ShareMode;
  until: Date | null;
}

const modeAt = (setting: Setting, at: Date): ShareMode => settingAt(setting, at)?.mode ?? 'off';

/**
 * What a change takes away, now or later. A setting only changes at its ends, so these moments are all there is to
 * look at. Looking only at now would miss "off for good, but exact for the next minute".
 */
function limitOf(before: Setting, after: Setting, now: Date): Limit | null {
  const ends = [before.tempUntil, after.tempUntil].filter((end) => end !== null).filter((end) => end > now);
  for (const at of [now, ...ends.toSorted((a, b) => a.getTime() - b.getTime())]) {
    const [was, is] = [modeAt(before, at), modeAt(after, at)];
    if (is === was || mostCareful([was, is]) !== is) continue;
    const { tempUntil } = after;
    return { mode: is, until: tempUntil && at < tempUntil ? tempUntil : null };
  }
  return null;
}

/** A child may limit an admin, but not in silence: every admin hears of it. See `docs/FEATURES.md` 1. */
export async function tellAdmins(ctx: Ctx, child: Member, before: Settings, after: Settings): Promise<void> {
  const now = ctx.clock.now();
  const admins = (await ctx.access.family(child.familyId)).filter((member) => isAdmin(member));
  const limits = new Map<string, Limit>();
  for (const { id } of admins) {
    const [old, current] = [before.get(id)?.mine, after.get(id)?.mine];
    const limit = old && current ? limitOf(old, current, now) : null;
    if (limit) limits.set(id, limit);
  }
  const [first] = limits.values();
  if (!first) return;

  const { id: memberId, familyId, displayName: name } = child;
  const names = admins.filter((admin) => limits.has(admin.id)).map((admin) => admin.displayName);
  const tell = (to: string[], title: Text, body: Text, { until }: Limit) =>
    ctx.notify({
      type: 'share.limited',
      familyId,
      to,
      about: memberId,
      channel: 'family',
      title,
      body: until ? { key: 'sharing.forNow', params: { what: body, end: endOf(until, now) } } : body,
      tag: `share:${memberId}`,
      link: `/member/${memberId}`,
      data: { memberId },
    });

  for (const [id, limit] of limits) {
    const isOff = limit.mode === 'off';
    const title: Text = { key: isOff ? 'sharing.off' : 'sharing.approximate', params: { name } };
    const body: Text = { key: isOff ? 'sharing.offForYou' : 'sharing.approximateForYou', params: { name } };
    await tell([id], title, body, limit);
  }
  // One request changes everybody in the same way, so what is true of the first is true of all.
  const body = first.mode === 'off' ? 'sharing.offForOthers' : 'sharing.approximateForOthers';
  const others = admins.map((admin) => admin.id).filter((id) => !limits.has(id));
  if (others.length === 0) return;
  await tell(
    others,
    { key: 'sharing.changed', params: { name } },
    { key: body, params: { name, names: names.join(', ') } },
    first,
  );
}

/** "17:00" says enough about the hours ahead; anything later needs its day. */
const endOf = (until: Date, now: Date) => (until <= plus(now, '18h') ? { time: until } : { dateTime: until });
