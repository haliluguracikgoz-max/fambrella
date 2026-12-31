import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text } from '../../core/i18n.ts';
import { plus } from '../../core/time.ts';
import type { SosReason, SosRow } from '../../db/schema/index.ts';
import { beganAt, pointOf } from './rows.ts';

/** What stands on the screens of the others when somebody needs help, and when it is over. */

interface Words {
  title: Text;
  body: Text;
}

export interface Neutral {
  title: string;
  body: string;
  /** `default`: as any message sounds on that phone, or does not. */
  sound: 'none' | 'default';
}

/**
 * What stands on the phone of somebody who is close by, for everybody who looks at it: no name and no SOS, because the
 * danger may be one of them. The page behind it says all of it.
 */
export const neutral = (ctx: Ctx, reader: Member, sound: Neutral['sound'] = 'none'): Neutral => ({
  title: 'Fambrella',
  body: ctx.t(reader, 'sos.neutral'),
  sound,
});

/** Short facts on one line. */
const oneLine = (facts: Text[]): Text =>
  facts.reduce((first, second) => ({ key: 'sos.both', params: { first, second } }));

export function alarmText(sos: SosRow, person: Member, where: Text | null, now: Date): Words {
  const name = person.displayName;
  const time = { time: beganAt(sos) };
  // A phone without a connection may have called hours ago. Whoever hears it only now has to know that.
  const isLate = now >= plus(beganAt(sos), '2m');
  if (sos.kind === 'silent') {
    return {
      title: { key: 'sos.silentTitle' },
      body: isLate
        ? { key: 'sos.silentLateBody', params: { name, time } }
        : { key: 'sos.silentBody', params: { name } },
    };
  }
  // Known without a name is not unknown. Most families enter their home only after a few days.
  const facts: Text[] = [where ?? { key: pointOf(sos) ? 'sos.onTheMap' : 'sos.noPosition' }];
  if (sos.kind === 'crash') facts.push({ key: 'sos.crashBody' });
  if (isLate) facts.push({ key: 'sos.began', params: { time } });
  if (sos.note) facts.push({ key: 'sos.note', params: { note: sos.note } });
  return {
    title: { key: sos.kind === 'crash' ? 'sos.crashTitle' : 'sos.startTitle', params: { name } },
    body: oneLine(facts),
  };
}

export interface Ending {
  reason: SosReason;
  /** Who ended it for a child or an elder. Null: the person did, or nobody and it ran out. */
  admin: Member | null;
}

/** Only the person can say that all is well. When it ends in any other way, everybody has to read that. */
export function endText({ kind }: SosRow, person: Member, { reason, admin }: Ending): Words {
  const params = { name: person.displayName };
  const isSilent = kind === 'silent';
  if (reason === 'expired') {
    return {
      title: { key: 'sos.expiredTitle', params },
      body: { key: isSilent ? 'sos.silentExpiredBody' : 'sos.expiredBody' },
    };
  }
  if (admin) {
    return {
      title: { key: 'sos.endedTitle', params },
      body: {
        key: reason === 'helped' ? 'sos.helpedBody' : 'sos.endedBody',
        params: { ...params, by: admin.displayName },
      },
    };
  }
  if (reason === 'mistake') {
    return {
      title: { key: 'sos.mistakeTitle' },
      body: { key: isSilent ? 'sos.silentMistakeBody' : 'sos.mistakeBody', params },
    };
  }
  return {
    title: { key: 'sos.safeTitle', params },
    body: { key: isSilent ? 'sos.silentSafeBody' : 'sos.safeBody' },
  };
}

/** The member who ended it, seen from one family of the person. */
export const endedBy = (person: Member, { reason, admin }: Ending): string | null =>
  admin?.id ?? (reason === 'expired' ? null : person.id);
