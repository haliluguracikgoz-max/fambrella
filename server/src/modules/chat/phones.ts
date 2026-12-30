import { eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import type { Text, TextParam } from '../../core/i18n.ts';
import { readPrefs } from '../../core/notify.ts';
import { plus, type Duration } from '../../core/time.ts';
import { families, type MessageRow } from '../../db/schema/index.ts';
import { unread, type View } from './view.ts';

/** A phone that was off for a while still says that something was written. */
const WORTH: Duration = '7d';
const LONGEST_PREVIEW = 300;

/** One notification per conversation: a new message takes the place of the earlier one. */
export const tagOf = (conversationId: string) => `chat:${conversationId}`;

/** What somebody typed, on one line and never cut inside a letter or an emoji. */
function preview(body: string): string {
  const line = body.replace(/\s+/g, ' ');
  if (line.length <= LONGEST_PREVIEW) return line;
  let end = 0;
  for (const { index, segment } of new Intl.Segmenter().segment(line)) {
    if (index + segment.length > LONGEST_PREVIEW) break;
    end = index + segment.length;
  }
  return `${line.slice(0, end).trimEnd()}…`;
}

const length = (ms: number) => {
  const seconds = Math.max(1, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** Words that may run in the other direction than the sentence around them. */
const apart = (text: string) => `\u2068${text}\u2069`;

/** The newest message, and how many more are waiting. In the family conversation with the name of the author. */
function words(view: View, row: MessageRow, author: string, count: number): Text | string {
  const said: TextParam =
    row.voiceMs === null
      ? preview(row.body ?? '')
      : { key: 'chat.voice', params: { length: length(row.voiceMs) } };
  const text: TextParam =
    view.row.kind === 'direct'
      ? said
      : {
          key: 'chat.from',
          params: { name: apart(author), text: typeof said === 'string' ? apart(said) : said },
        };
  return count > 1 ? { key: 'chat.withMore', params: { text, count: count - 1 } } : text;
}

/** Tells everybody else that something was written, but nobody whose app is off: they hear nothing of the family. */
export async function tellPhones(ctx: Ctx, view: View, row: MessageRow): Promise<void> {
  const { id, familyId, kind } = view.row;
  const areOff = new Set(
    (await ctx.access.family(familyId)).filter((one) => one.offSince).map((one) => one.id),
  );
  const others = view.people.filter(
    (person) => person.active && person.id !== row.fromId && !areOff.has(person.id),
  );
  const author = view.people.find((person) => person.id === row.fromId)?.displayName ?? '';
  const [family] = await ctx.db
    .select({ name: families.name })
    .from(families)
    .where(eq(families.id, familyId));
  const waiting = await unread(
    ctx,
    id,
    others.map((person) => person.id),
  );
  const payload = { conversationId: id, messageId: row.id };

  const sameWords = new Map<number, string[]>();
  for (const person of others) {
    if (!person.muted && (await readPrefs(ctx, person.id)).chat) {
      const count = waiting.get(person.id) ?? 1;
      sameWords.set(count, [...(sameWords.get(count) ?? []), person.id]);
    } else if (person.userId) {
      // The phone still confirms that it has the message: who wants to be left alone is nobody else's business.
      await ctx.link.send([person.userId], {
        type: 'chat.message',
        familyId,
        memberId: person.id,
        subjectId: row.fromId,
        priority: 'low',
        expiresAt: plus(ctx.clock.now(), WORTH),
        replaceKey: tagOf(id),
        data: payload,
      });
    }
  }
  for (const [count, to] of sameWords) {
    await ctx.notify({
      type: 'chat.message',
      familyId,
      to,
      about: row.fromId,
      // In a silent SOS too: they wrote it themselves, and it stands in the conversation already.
      evenFrozen: true,
      channel: 'chat',
      title: kind === 'family' ? (family?.name ?? '') : author,
      body: words(view, row, author, count),
      tag: tagOf(id),
      link: `/chat/${id}`,
      buttons: [
        { id: 'reply', label: { key: 'chat.reply' }, action: 'chat.reply', payload, input: 'text' },
        { id: 'read', label: { key: 'chat.markRead' }, action: 'chat.read', payload },
      ],
      ttl: WORTH,
      listed: false,
      data: payload,
    });
  }
}
