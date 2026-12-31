import { randomUUID } from 'node:crypto';
import { and, asc, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import { media as table, type MediaRow } from '../../db/schema/index.ts';
import { deriveKey, hmac, safeEqual } from '../crypto.ts';
import type { Ctx } from '../ctx.ts';
import { AppError } from '../errors.ts';
import { ms, plus, type Duration } from '../time.ts';
import { DAY, roomFrom, type Amount } from './daily.ts';
import type { FileStore } from './files.ts';
import { recognize, withoutMetadata, type MediaType } from './types.ts';

/** What a module says about its files. */
export interface MediaKind {
  /** Recognized from the content, never from the name or header the phone sent. */
  types: MediaType[];
  maxBytes: number;
  /** Whether this person may read this file. */
  mayRead: (file: MediaRow, userId: string) => Promise<boolean>;
  /** Accepted by `POST /families/:fid/media`. */
  upload?: boolean;
  /** This much of what somebody may send in a day is kept free from all other kinds. */
  keptFree?: Amount;
}

export interface Media {
  /** Declares a kind of file, for example `voice`. */
  kind(name: string, kind: MediaKind): void;
  kinds(): ReadonlyMap<string, MediaKind>;
  /** Checks, cleans and stores a file. It disappears after a day unless somebody calls `keep`. */
  store(file: { kind: string; bytes: Buffer; ownerId: string; familyId?: string }): Promise<MediaRow>;
  /** The file is really used now, for ever or for a while. */
  keep(id: string, duration?: Duration): Promise<void>;
  remove(id: string): Promise<void>;
  /** All files of a person or a family. Nobody gets them any more from now on, and a moment later they are gone. */
  forget(whose: { ownerId: string } | { familyId: string }): Promise<void>;
  /** For somebody who is signed in. Throws `not_found`, also when they may not read it. */
  read(id: string, userId: string): Promise<{ bytes: Buffer; mime: string }>;
  /** For an address made by `photoUrl`. */
  readSigned(id: string, until: string, signature: string): Promise<{ bytes: Buffer; mime: string }>;
  /**
   * An address that works without signing in, for pictures in notifications, the widget and the app. Whoever has one
   * can open it, also after they have left the family, so it lives for a week at most. It changes twice a week while
   * the file behind it never does: whoever keeps a picture keeps it by the path, without what follows the `?`.
   */
  photoUrl(photoId: string | null): string | null;
  /** Until when the addresses open that are made now. */
  opensUntil(): Date;
}

const UNUSED_FOR: Duration = '24h';
/** A new address every so often. The last one still works while the next one is on its way to all phones. */
const ADDRESS_STEP = ms('84h');

export function createMedia(ctx: Ctx, files: FileStore): Media {
  const kinds = new Map<string, MediaKind>();
  const key = deriveKey(ctx.env.SECRET, 'media address');
  const sign = (id: string, until: string) => hmac(key, `${id}:${until}`).slice(0, 24);

  const find = async (id: string): Promise<MediaRow> => {
    const isThere = or(isNull(table.expiresAt), gt(table.expiresAt, ctx.clock.now()));
    const [row] = await ctx.db
      .select()
      .from(table)
      .where(and(eq(table.id, id), isThere));
    if (!row) throw new AppError('not_found');
    return row;
  };
  /** What was removed again takes no room and does not count. */
  const requireRoom = async (file: Pick<MediaRow, 'kind' | 'size' | 'createdAt'> & { ownerId: string }) => {
    const { ownerId, kind, createdAt: now } = file;
    await ctx.db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`media:${ownerId}`}, 0))`);
    const sent = await ctx.db
      .select({ kind: table.kind, size: table.size, createdAt: table.createdAt })
      .from(table)
      .where(and(eq(table.ownerId, ownerId), gt(table.createdAt, plus(now, `-${DAY}`))))
      .orderBy(asc(table.createdAt));
    const keptFree = new Map(
      [...kinds].flatMap(([name, one]) => (one.keptFree ? [[name, one.keptFree]] : [])),
    );
    const until = roomFrom(sent, file, keptFree);
    if (!until) return;
    // Not `rate_limited`: with that a phone waits in silence, and with everything that was written after it.
    throw new AppError('conflict', {
      text: { key: 'common.sentALot', params: { kind, time: { dateTime: until } } },
      details: { until },
    });
  };
  const load = async (row: MediaRow) => {
    const bytes = await files.read(row.id);
    if (!bytes) throw new AppError('not_found');
    return { bytes, mime: row.mime };
  };

  const media: Media = {
    kind(name, kind) {
      if (kinds.has(name)) throw new Error(`Files of kind ${name} are already declared`);
      kinds.set(name, kind);
    },
    kinds: () => kinds,

    async store({ kind: name, bytes, ownerId, familyId }) {
      const kind = kinds.get(name);
      if (!kind) throw new Error(`No files of kind ${name} are declared`);
      if (bytes.length > kind.maxBytes)
        throw new AppError('invalid_request', { text: { key: 'common.fileTooLarge' } });
      const type = recognize(bytes);
      if (!type || !kind.types.includes(type)) {
        throw new AppError('invalid_request', { text: { key: 'common.fileNotSupported' } });
      }
      const clean = withoutMetadata(bytes, type);
      const now = ctx.clock.now();
      const row = {
        id: randomUUID(),
        kind: name,
        ownerId,
        familyId: familyId ?? null,
        mime: type,
        size: clean.length,
        createdAt: now,
        expiresAt: plus(now, UNUSED_FOR),
      };
      // First the row: a file without one would never be cleaned up.
      await ctx.db.transaction(async (tx) => {
        await requireRoom(row);
        await tx.insert(table).values(row);
      });
      await files.write(row.id, clean, type);
      return row;
    },

    async keep(id, duration) {
      const expiresAt = duration ? plus(ctx.clock.now(), duration) : null;
      await ctx.db.update(table).set({ expiresAt }).where(eq(table.id, id));
    },

    async remove(id) {
      await files.remove(id);
      await ctx.db.delete(table).where(eq(table.id, id));
    },

    async forget(whose) {
      const theirs =
        'ownerId' in whose ? eq(table.ownerId, whose.ownerId) : eq(table.familyId, whose.familyId);
      const rows = await ctx.db
        .update(table)
        .set({ expiresAt: ctx.clock.now() })
        .where(theirs)
        .returning({ id: table.id });
      const removeAll = async () => {
        for (const { id } of rows) await media.remove(id);
      };
      // Whatever fails here is found again by the clean-up.
      await ctx.afterCommit(() => ctx.background.add(removeAll()));
    },

    async read(id, userId) {
      const row = await find(id);
      if (!(await kinds.get(row.kind)?.mayRead(row, userId))) throw new AppError('not_found');
      return load(row);
    },

    async readSigned(id, until, signature) {
      const end = Number(until);
      // Later than any we make now: from the time when they lived for two months.
      const isOver = end < ctx.clock.now().getTime() || end > media.opensUntil().getTime();
      if (isOver || !safeEqual(signature, sign(id, until))) throw new AppError('not_found');
      return load(await find(id));
    },

    photoUrl(photoId) {
      if (!photoId) return null;
      const until = String(media.opensUntil().getTime());
      return `${ctx.env.API_URL}/v1/media/${photoId}?until=${until}&key=${sign(photoId, until)}`;
    },
    opensUntil: () => new Date((Math.floor(ctx.clock.now().getTime() / ADDRESS_STEP) + 2) * ADDRESS_STEP),
  };

  ctx.cleanup.add('media', async (now) => {
    const rows = await ctx.db
      .select({ id: table.id })
      .from(table)
      .where(or(lte(table.expiresAt, now), and(isNull(table.ownerId), isNull(table.familyId))))
      .limit(500);
    for (const { id } of rows) await media.remove(id);
  });
  return media;
}
