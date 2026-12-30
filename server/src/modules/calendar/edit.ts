import { isDeepStrictEqual } from 'node:util';
import { firstDay, regular, reschedule, split, type Every, type When } from './repeat.ts';
import { inZone, type CalendarEvent, type Content, type Own } from './store.ts';

/** Changing one occurrence, this and the following, or all. Nothing here touches the database. */

export type Scope = 'one' | 'following' | 'all';

/** Only what is new. */
export interface Edit {
  content: Partial<Content>;
  /** When the occurrence the person looks at is now. */
  when?: When;
  repeat?: { every: Every; until: string | null };
  timezone?: string;
}

export interface Edited {
  /** The event to which the occurrence belongs now, and what it is called there. */
  event: CalendarEvent;
  day: string;
  /** The same part as it was before. */
  before: CalendarEvent;
  /** What remains in front of it, when the event was cut in two. */
  head: CalendarEvent | null;
}

/** What the occurrence of a day says, or the event as a whole. */
export const contentOn = (event: CalendarEvent, day: string | null): Content => ({
  ...event.content,
  ...(day !== null && event.own.get(day)?.content),
});

export const isEmpty = ({ series, own }: CalendarEvent) => firstDay(series, own) === null;

const pick = (content: Partial<Content>, keep: (key: keyof Content) => boolean): Partial<Content> =>
  Object.fromEntries(Object.entries(content).filter(([key]) => keep(key as keyof Content)));

const isPlain = ({ cancelled, when, content }: Own) =>
  !cancelled && when === null && Object.keys(content).length === 0;

/** `day` is the occurrence the person looks at. If the event has to be cut, the later part gets `newId`. */
export function edit(event: CalendarEvent, scope: Scope, day: string, change: Edit, newId: string): Edited {
  if (scope === 'one') return { event: editOne(event, day, change), day, before: event, head: null };
  const { head, tail } = scope === 'following' ? cutBefore(event, day, newId) : { head: null, tail: event };
  // With nothing left in front, all that is left was meant.
  const before = head ? tail : event;
  return { ...editAll(before, day, change), before, head };
}

function editOne(event: CalendarEvent, day: string, { content, when }: Edit): CalendarEvent {
  const now = event.own.get(day);
  const mine = { ...now?.content, ...content };
  const moved = when ?? now?.when ?? null;
  // What is again as in the event also follows it again.
  const own: Own = {
    cancelled: false,
    when: isDeepStrictEqual(moved, regular(event.series, day)) ? null : moved,
    content: pick(mine, (key) => !isDeepStrictEqual(mine[key], event.content[key])),
  };
  const all = new Map(event.own).set(day, own);
  if (isPlain(own)) all.delete(day);
  return { ...event, own: all };
}

/**
 * What was changed is now the same everywhere, also where one occurrence had its own; everything else that is special
 * about one stays.
 */
function editAll(
  event: CalendarEvent,
  day: string,
  { content, when, repeat, timezone = event.series.timezone }: Edit,
): { event: CalendarEvent; day: string } {
  const now = when ?? regular(event.series, day);
  if (!now) throw new RangeError(`Nothing happens on ${day}`);
  const { every, until } = repeat ?? event.series;
  const to = inZone(now, timezone);
  const { series, rename } = reschedule(event.series, day, to, { every, until, timezone });

  const own = new Map<string, Own>();
  for (const [old, one] of event.own) {
    const name = rename(old);
    const kept: Own = {
      cancelled: one.cancelled,
      when: when || !one.when ? null : inZone(one.when, timezone),
      content: pick(one.content, (key) => !(key in content)),
    };
    if (name !== null && !isPlain(kept)) own.set(name, kept);
  }
  return { event: { ...event, content: { ...event.content, ...content }, series, own }, day: to.startDay };
}

/** Everything from this day on becomes an event of its own. `head` is null when nothing is left before it. */
export function cutBefore(
  event: CalendarEvent,
  day: string,
  newId: string,
): { head: CalendarEvent | null; tail: CalendarEvent } {
  const { before, after } = split(event.series, day);
  const part = (keep: (name: string) => boolean) => new Map([...event.own].filter(([name]) => keep(name)));
  const head = { ...event, series: before, own: part((name) => name < day) };
  const tail = { ...event, id: newId, series: after, own: part((name) => name >= day) };
  return { head: isEmpty(head) ? null : head, tail };
}

export const cancelOne = (event: CalendarEvent, day: string): CalendarEvent => ({
  ...event,
  own: new Map(event.own).set(day, { cancelled: true, when: null, content: {} }),
});
