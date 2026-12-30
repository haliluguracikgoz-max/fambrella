import { eq, lt, notExists } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import {
  actionUses,
  deviceCalls,
  devices,
  emergencies,
  emergencyViewers,
  envelopes,
  jobs,
  liveRequests,
  mailSends,
} from '../db/schema/index.ts';
import type { Ctx } from './ctx.ts';
import { plus, type Duration } from './time.ts';

/** How long core keeps what it needs only for a while. What a module stores, the module cleans up. */
export function addRetention(ctx: Ctx): void {
  const keep = (name: string, since: PgColumn, kept: Duration) =>
    ctx.cleanup.add(name, (now) => ctx.db.delete(since.table).where(lt(since, plus(now, `-${kept}`))));

  // Until then a notification that is shown somewhere can still be taken back.
  keep('envelopes', envelopes.expiresAt, '2d');
  // A phone that was off for weeks repeats what it has said if it never heard the answer.
  keep('calls of phones', deviceCalls.handledAt, '30d');
  keep('pressed buttons', actionUses.usedAt, '30d');
  keep('live requests', liveRequests.untilAt, '1d');
  keep('failed jobs', jobs.failedAt, '30d');
  // The quota for mails counts by month.
  keep('sent mails', mailSends.sentAt, '62d');
  // Its model and versions. Whoever signs in on it again is on a new phone, and gets the mail that says so.
  keep('signed-out phones', devices.revokedAt, '90d');

  // Longer than the SOS can be read and than any position lives that a silent one keeps from somebody.
  keep('emergencies', emergencies.endedAt, '91d');
  ctx.cleanup.add('viewers of emergencies', () =>
    ctx.db
      .delete(emergencyViewers)
      .where(
        notExists(ctx.db.select().from(emergencies).where(eq(emergencies.sosId, emergencyViewers.sosId))),
      ),
  );
}
