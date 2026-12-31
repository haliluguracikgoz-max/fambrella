import type { Presence } from '../../core/presence.ts';
import { SILENT_AFTER } from '../../core/phones.ts';
import { localDay, plus } from '../../core/time.ts';
import type { PhoneNews } from '../../db/schema/index.ts';
import { afterQuiet, hoursOn, type Hours } from './hours.ts';

export interface PassedOn {
  news: PhoneNews;
  at: Date;
}

/** How a phone looks to one person, what they heard about it, and what matters to them. */
export interface View {
  now: Date;
  /** Of whoever has the phone. */
  timezone: string;
  state: Presence['state'];
  /** The last sign of the phone, or when the last device was signed out. */
  since: Date;
  hasDevice: boolean;
  told: { news: PhoneNews; at: Date } | null;
  isClose: boolean;
  /** What was said to the close contacts and reached none of them, and when it is the turn of this person. */
  passedOn: PassedOn | null;
  /** An admin, and the phone belongs to a child. */
  looksAfterChild: boolean;
  /** They want to hear of batteries and phones that are off. */
  isInterested: boolean;
  /** The person wants the close contacts to hear of it when the phone cannot be reached. */
  tellClose: boolean;
  /** The hours in which inactivity is watched. Null: it is not. */
  hours: Hours | null;
}

/**
 * A restart sends the same last word as switching off, and whoever signs out may be signing in on a new phone. So
 * nobody hears of either before this time has passed.
 */
export const GRACE = '5m';

/** What this person is to hear next about the phone, and when. Null: nothing, as things are now. */
export function nextNews(view: View): { news: PhoneNews | 'back'; at: Date } | null {
  const { now, timezone, state, since, hasDevice, told, isClose, passedOn, isInterested, hours } = view;
  switch (state) {
    case 'sos':
      // The SOS is the louder one, and its page says how the phone is.
      return null;
    case 'ok':
    case 'low_battery':
      return told && { news: 'back', at: now };
    case 'paused': {
      const matters = told !== null || view.looksAfterChild || (isClose && hours !== null);
      return matters && told?.news !== 'paused' ? { news: 'paused', at: now } : null;
    }
    case 'off':
    case 'unreachable':
  }
  if (told?.news === 'unreachable') return null;
  if (!isClose) {
    const matters = isInterested || (hours !== null && passedOn?.news === 'unreachable');
    return matters && told?.news !== passedOn?.news ? passedOn : null;
  }
  if (state === 'off' && isInterested && told?.news !== 'off') return { news: 'off', at: plus(since, GRACE) };
  if (state === 'unreachable' && isInterested && view.tellClose) {
    return { news: 'unreachable', at: hasDevice ? now : plus(since, GRACE) };
  }
  if (!hours) return null;
  // A phone that says nothing cannot notice a fall. Whoever read in the evening that it was switched off, as on many
  // evenings, reads the next morning that it still is.
  const from = told?.news === 'off' ? hoursOn(localDay(told.at, timezone), hours, timezone).to : since;
  const at = afterQuiet(now, from, hasDevice ? SILENT_AFTER : GRACE, hours, timezone);
  return at && { news: 'unreachable', at };
}
