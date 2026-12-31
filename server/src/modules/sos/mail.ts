import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import type { Text } from '../../core/i18n.ts';
import type { MailContent } from '../../core/mail/layout.ts';
import { sosResponses, users, type SosReason, type SosRow } from '../../db/schema/index.ts';
import { beganAt, isOpen, load, pointOf, tagOf } from './rows.ts';
import { onceEach } from './tell.ts';
import { whereIs, whereText } from './where.ts';
import { alarmText, endText } from './words.ts';

/** Opens in the map app or the browser of any phone. Five decimals are one metre. */
const mapLink = ({ lat, lng }: { lat: number; lng: number }) =>
  `https://maps.google.com/?q=${lat.toFixed(5)},${lng.toFixed(5)}`;

/**
 * Copies by e-mail for whoever has no phone at hand: to everybody who was told, except the person in danger. Safe to
 * run again: a mail with the same key is sent once.
 */
export async function mail(ctx: Ctx, sosId: string, about: 'start' | 'loud' | 'end'): Promise<void> {
  const emergency = await load(ctx, sosId);
  // An alarm that is over is no news any more.
  if (!emergency || (about !== 'end' && !isOpen(emergency))) return;
  const { sos, families } = emergency;
  const rows = await ctx.db.select().from(sosResponses).where(eq(sosResponses.sosId, sosId));
  const mailed = rows.filter((row) => row.mailedAt !== null).map((row) => row.memberId);
  let failed = 0;

  for (const { person, receivers } of onceEach(await ctx.emergencies.viewers(sosId))) {
    const here = families.find((family) => family.familyId === person.familyId);
    if (!here || (here.endedAt !== null) !== (about === 'end')) continue;
    // Whoever is close by may be sharing a screen with the danger.
    const readers = receivers
      .filter(({ member, quiet }) => !quiet && (about !== 'end' || mailed.includes(member.id)))
      .map(({ member }) => member);
    if (readers.length === 0) continue;
    const content = here.reason
      ? await endMail(ctx, sos, person, here.reason, here.endedBy)
      : await alarmMail(ctx, sos, person);
    const addresses = await addressesOf(ctx, readers);
    for (const reader of readers) {
      const to = addresses.get(reader.userId);
      if (to === undefined) continue;
      const key = `${tagOf(sosId)}:${about}:${reader.userId}`;
      const notes: Text[] = [{ key: 'sos.mailWhy', params: { name: person.displayName } }];
      try {
        await ctx.mailer.send({ kind: 'sos', to, reader, key, ...content, notes });
      } catch {
        // One address that does not work must not cost the others their mail. The job tries it again.
        failed += 1;
        continue;
      }
      await ctx.db
        .update(sosResponses)
        .set({ mailedAt: ctx.clock.now() })
        .where(
          and(
            eq(sosResponses.sosId, sosId),
            eq(sosResponses.memberId, reader.id),
            isNull(sosResponses.mailedAt),
          ),
        );
    }
  }
  if (failed > 0) throw new AppError('mail_unavailable');
}

const openButton = (ctx: Ctx, sosId: string) => ({
  label: { key: 'sos.mailOpen' } as const,
  url: `${ctx.env.WEB_URL}/sos/${sosId}`,
});

async function alarmMail(ctx: Ctx, sos: SosRow, person: Member): Promise<MailContent> {
  const isSilent = sos.kind === 'silent';
  const point = pointOf(sos);
  const where = whereText(await whereIs(ctx, person.familyId, point));
  const { title, body } = alarmText(sos, person, where, beganAt(sos));
  const phone: Text[] =
    person.phone && !isSilent ? [{ key: 'sos.mailPhone', params: { phone: person.phone } }] : [];
  return {
    subject: isSilent ? { key: 'sos.mailSilentSubject', params: { name: person.displayName } } : title,
    preview: body,
    title,
    paragraphs: [
      body,
      { key: 'sos.mailStarted', params: { at: { dateTime: beganAt(sos) } } },
      ...phone,
      { key: isSilent ? 'sos.mailSilentAct' : 'sos.mailAct' },
    ],
    button: point ? { label: { key: 'sos.mailMap' }, url: mapLink(point) } : openButton(ctx, sos.id),
  };
}

async function endMail(
  ctx: Ctx,
  sos: SosRow,
  person: Member,
  reason: SosReason,
  endedBy: string | null,
): Promise<MailContent> {
  const others = (await ctx.access.everybody(person.familyId)).filter(({ id }) => id !== person.id);
  const { title, body } = endText(sos, person, {
    reason,
    admin: others.find(({ id }) => id === endedBy) ?? null,
  });
  return { subject: title, preview: body, title, paragraphs: [body], button: openButton(ctx, sos.id) };
}

async function addressesOf(ctx: Ctx, people: Member[]): Promise<Map<string, string>> {
  const rows = await ctx.db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(
      inArray(
        users.id,
        people.map((one) => one.userId),
      ),
    );
  return new Map(rows.map(({ id, email }) => [id, email]));
}
