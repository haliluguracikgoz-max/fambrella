import type { Role } from '../../db/schema/index.ts';
import type { Ctx } from '../ctx.ts';
import type { FileStore } from '../media/files.ts';
import { plus, type Duration } from '../time.ts';
import type { Age } from './age.ts';

declare module '../jobs.ts' {
  interface JobPayload {
    'marker.set': { name: string };
  }
}

/** What each of them is about, and more where the first id does not say it all. */
interface Details {
  /** This user has deleted the account. */
  deleted: undefined;
  /** This member has left the family, or was removed. */
  left: undefined;
  /** This member has another role. */
  role: Role;
  /** We have suspended this user, or let them write again. */
  suspended: 'on' | 'off';
  /** We have taken this message or this photo away. */
  removed: undefined;
  /** This user keeps no health data with us any more. */
  noHealth: undefined;
  /** This user has left somebody out of their silent SOS: another user, or one of their emergency contacts. */
  leftOut: string;
}
export type MarkerKind = keyof Details;
export type Marker = {
  [K in MarkerKind]: { kind: K; id: string; detail: Details[K]; at: Date };
}[MarkerKind];

/**
 * What an old copy of the database must not undo when it is put back. Each is an empty file whose name holds a time and
 * random ids, which mean nothing to anybody without the database or a copy of it.
 */
export interface Markers {
  /** Belongs into the transaction in which it happens. */
  set<K extends MarkerKind>(
    kind: K,
    id: string,
    ...detail: Details[K] extends undefined ? [] : [Details[K]]
  ): Promise<void>;
}

const FOLDER = 'markers';
/** Longer than the oldest backup is kept, which is 30 days. */
const KEPT: Duration = '35d';

function parse(name: string): Marker | null {
  const [, at, kind, id, detail] =
    /^markers\/(\d+)_([a-zA-Z]+)_([0-9a-f-]+)(?:_([0-9a-z-]+))?$/.exec(name) ?? [];
  return at === undefined ? null : ({ kind, id, detail, at: new Date(Number(at)) } as Marker);
}

/** Oldest first. */
export async function readMarkers(files: FileStore, since: Date): Promise<Marker[]> {
  const all = (await files.list(FOLDER)).map(parse).filter((marker) => marker !== null);
  return all.filter(({ at }) => at >= since).sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function createMarkers(ctx: Ctx, files: FileStore, age: Age): Markers {
  // As a job, so that none is lost when the file store does not answer, however long. The step after it closes the gap: whatever
  // database is put back from before this moment is noticed.
  ctx.jobs.handle(
    'marker.set',
    async ({ name }) => {
      await files.write(name, Buffer.alloc(0), 'application/octet-stream');
      await age.check();
    },
    { transaction: false, endless: true },
  );
  ctx.cleanup.add('markers', async (now) => {
    for (const name of await files.list(FOLDER)) {
      const marker = parse(name);
      if (marker && marker.at < plus(now, `-${KEPT}`)) await files.remove(name);
    }
  });

  return {
    async set(...[kind, id, detail]) {
      const now = ctx.clock.now();
      const name = `${FOLDER}/${[now.getTime(), kind, id, detail].filter((part) => part !== undefined).join('_')}`;
      await ctx.jobs.schedule({ key: name, kind: 'marker.set', runAt: now, payload: { name } });
    },
  };
}
