import type { GrantRow, ShareMode, ShareRow } from '../db/schema/index.ts';
import { earlier, later } from './time.ts';

/** The rules of who sees whom, without a database, so that every case can be tested. */

export type View = 'precise' | 'approximate' | 'none';

export interface Sight {
  view: View;
  /** Since when without interruption. Nothing is shown because of this view that was recorded before. */
  since: Date;
  /** With `none`: whose switch is off, seen from the viewer. */
  blockedBy: 'me' | 'them' | null;
  /** Only a silent SOS opens this view. The person's own phone must not show that somebody is watching. */
  secret: boolean;
}

export type Setting = Pick<
  ShareRow,
  'mode' | 'modeSince' | 'modeChosen' | 'tempMode' | 'tempFrom' | 'tempUntil'
>;

export interface ShareChange {
  mode?: ShareMode | undefined;
  /** For a while, then back to `mode`. Null ends it now. */
  temp?: { mode: ShareMode; until: Date } | null | undefined;
}

interface InForce {
  mode: ShareMode;
  since: Date;
}

/**
 * What one direction said at a moment. Null when we do not know, which counts as off: the row remembers only the
 * latest change, and guessing would show positions from a time when sharing was off.
 */
export function settingAt(setting: Setting | undefined, at: Date): InForce | null {
  if (!setting) return null;
  const { mode, modeSince, tempMode, tempFrom, tempUntil } = setting;
  if (tempMode && tempFrom && tempUntil && at >= tempFrom) {
    return at < tempUntil
      ? { mode: tempMode, since: tempFrom }
      : { mode, since: later(modeSince, tempUntil) };
  }
  return at >= modeSince ? { mode, since: modeSince } : null;
}

const CAREFUL: ShareMode[] = ['off', 'approximate', 'precise'];
/** The one that shows least; `precise` when nothing was ever limited. */
export const mostCareful = (modes: ShareMode[]): ShareMode =>
  CAREFUL.find((mode) => modes.includes(mode)) ?? 'precise';

/** `mode` alone also ends a temporary setting: somebody who presses "off" must be off. */
export function changeSetting(old: Setting | undefined, change: ShareChange, now: Date): Setting {
  if (old && change.mode === undefined && change.temp === undefined) return old;
  const inForce = settingAt(old, now);
  const since = (mode: ShareMode) => (inForce?.mode === mode ? inForce.since : now);
  const mode = change.mode ?? old?.mode ?? 'off';
  const temp = change.temp && change.temp.mode !== mode && change.temp.until > now ? change.temp : null;
  return {
    mode,
    modeSince: since(mode),
    modeChosen: change.mode !== undefined || (old?.modeChosen ?? false),
    tempMode: temp?.mode ?? null,
    tempFrom: temp && since(temp.mode),
    tempUntil: temp?.until ?? null,
  };
}

/**
 * How somebody starts towards a newcomer: as carefully as towards the others, now and later. So a pause also covers
 * whoever joins meanwhile, and it ends for them as well. What is open only for a while opens nothing to somebody new.
 */
export function towardsNewcomer(others: Setting[], forEverybody: ShareMode | null, now: Date): Setting {
  const modes = others.map((setting) => setting.mode);
  const mode = mostCareful(forEverybody ? [...modes, forEverybody] : modes);
  const pauses = others.flatMap(({ tempMode, tempUntil }) =>
    tempMode &&
    tempUntil &&
    tempUntil > now &&
    tempMode !== mode &&
    mostCareful([tempMode, mode]) === tempMode
      ? [{ mode: tempMode, until: tempUntil }]
      : [],
  );
  const pause = pauses.length > 0 && {
    mode: mostCareful(pauses.map((one) => one.mode)),
    until: pauses.map((one) => one.until).reduce(later),
  };
  return { ...changeSetting(undefined, { mode, temp: pause || null }, now), modeChosen: false };
}

export interface Pair {
  /** How the subject lets the viewer see them. */
  toViewer: Setting | undefined;
  /** How the viewer lets the subject see them: both directions must be on. */
  toSubject: Setting | undefined;
  grants: Pick<GrantRow, 'fromAt' | 'untilAt' | 'secret'>[];
}

export function sightAt(pair: Pair, at: Date): Sight {
  const theirs = settingAt(pair.toViewer, at);
  const mine = settingAt(pair.toSubject, at);
  const iShare = mine !== null && mine.mode !== 'off';
  const theyShare = theirs !== null && theirs.mode !== 'off';
  const both = iShare && theyShare;

  if (both && theirs.mode === 'precise') {
    return { view: 'precise', since: later(theirs.since, mine.since), blockedBy: null, secret: false };
  }
  const granted = pair.grants.filter((grant) => grant.fromAt <= at && at < grant.untilAt);
  if (granted.length > 0) {
    const since = granted.map((grant) => grant.fromAt).reduce(earlier);
    const secret = !both && granted.every((grant) => grant.secret);
    return { view: 'precise', since, blockedBy: null, secret };
  }
  if (both) {
    const since = later(theirs.since, mine.since);
    return { view: 'approximate', since, blockedBy: null, secret: false };
  }
  return { view: 'none', since: at, blockedBy: iShare ? 'them' : 'me', secret: false };
}
