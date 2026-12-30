import { and, asc, eq, isNotNull, isNull, min } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { comma, type Text } from '../../core/i18n.ts';
import { addDays, earlier, localDay, plus } from '../../core/time.ts';
import { listItems, lists, type ListItemRow, type ListKind, type ListRow } from '../../db/schema/index.ts';

/**
 * Whoever is given something is told once, not for every change. The message waits until nothing new came for a
 * minute, so that a list somebody is just writing arrives as one, but it does not wait for ever.
 */
const QUIET = '1m';
const LONGEST = '5m';
/** So many things are named in a message. */
const NAMED = 4;

const untold = (memberId: string) =>
  and(eq(listItems.assigneeId, memberId), isNotNull(listItems.untoldSince));

export async function tellSoon(ctx: Ctx, memberId: string): Promise<void> {
  const now = ctx.clock.now();
  const [first] = await ctx.db
    .select({ since: min(listItems.untoldSince) })
    .from(listItems)
    .where(untold(memberId));
  await ctx.jobs.schedule({
    key: `lists:tell:${memberId}`,
    kind: 'lists.tell',
    runAt: earlier(plus(now, QUIET), plus(first?.since ?? now, LONGEST)),
    payload: { memberId },
  });
}

/** One message for each list, with everything on it that is new for this person and still to do. */
async function tell(ctx: Ctx, memberId: string): Promise<void> {
  const rows = await ctx.db
    .select({ item: listItems, list: lists })
    .from(listItems)
    .innerJoin(lists, eq(lists.id, listItems.listId))
    .where(and(untold(memberId), isNull(listItems.offAt), isNull(listItems.doneAt), isNull(lists.deletedAt)))
    .orderBy(asc(listItems.position));
  await ctx.db.update(listItems).set({ untoldSince: null }).where(untold(memberId));

  const hushed = await hushedFor(ctx, memberId, new Set(rows.map(({ item }) => giverOf(item))));
  const told = rows.filter(({ item }) => !hushed.has(giverOf(item)));
  const byList = Map.groupBy(told, ({ list }) => list.id);
  for (const [first, ...others] of byList.values()) {
    if (!first) continue;
    const items = [first, ...others].map(({ item }) => item);
    await tellAbout(ctx, memberId, first.list, items);
  }
}

const giverOf = ({ stamps }: ListItemRow) => stamps.assigneeId?.by;

/** Who is in a silent SOS that leaves this person out: what they do now would not come from a dead phone. */
async function hushedFor(ctx: Ctx, memberId: string, givers: Set<string | undefined>) {
  const hushed = new Set<string | undefined>();
  for (const giver of givers) {
    if (giver && !(await ctx.emergencies.mayHear(giver, [memberId])).includes(memberId)) hushed.add(giver);
  }
  return hushed;
}

async function tellAbout(ctx: Ctx, memberId: string, list: ListRow, items: ListItemRow[]): Promise<void> {
  const family = await ctx.access.family(list.familyId);
  const receiver = family.find((member) => member.id === memberId);
  if (!receiver) return;
  const givers = new Set(items.map(giverOf));
  const giver = givers.size === 1 ? family.find((member) => givers.has(member.id)) : undefined;
  await ctx.notify({
    type: 'list.assigned',
    familyId: list.familyId,
    to: [memberId],
    ...(giver && { about: giver.id }),
    channel: 'lists',
    title: titleOf(list.kind, giver, items.length),
    body: bodyOf(ctx, receiver, items),
    tag: `list:${list.id}`,
    link: `/lists/${list.id}`,
    data: { listId: list.id, itemIds: items.map(({ id }) => id) },
    pref: 'lists',
  });
}

function titleOf(kind: ListKind, giver: Member | undefined, n: number): Text {
  const isTask = kind === 'tasks';
  if (!giver) return { key: isTask ? 'lists.tasksFor' : 'lists.errandsFor', params: { n } };
  return { key: isTask ? 'lists.taskFor' : 'lists.errandFor', params: { name: giver.displayName, n } };
}

/** "Süt 2, Ekmek", and for a single thing also its day: "Kombi servisini ara · Yarın". */
function bodyOf(ctx: Ctx, receiver: Member, items: ListItemRow[]): string {
  const words = items.map(({ text, amount }) => (amount === null ? text : `${text} ${amount}`));
  const [first = ''] = words;
  const day = items[0]?.dueAt;
  if (words.length === 1 && day) return `${first} · ${dayFor(ctx, receiver, day)}`;
  // "and 1 more" would take the place of that one.
  const more = words.length > NAMED + 1 ? words.length - NAMED : 0;
  const named = words.slice(0, words.length - more).join(comma(receiver.lang));
  return more > 0 ? ctx.t(receiver, 'lists.andMore', { items: named, n: more }) : named;
}

function dayFor(ctx: Ctx, receiver: Member, day: string): string {
  const today = localDay(ctx.clock.now(), receiver.timezone);
  if (day === today) return ctx.t(receiver, 'lists.today');
  if (day === addDays(today, 1)) return ctx.t(receiver, 'lists.tomorrow');
  return ctx.t(receiver, 'lists.day', { day: { day } });
}

export function register(ctx: Ctx): void {
  ctx.jobs.handle('lists.tell', ({ memberId }) => tell(ctx, memberId));
}
