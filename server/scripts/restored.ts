import { buildApp } from '../src/app.ts';
import { createServer } from '../src/core/context.ts';
import { readEnv } from '../src/core/env.ts';
import { createLogger } from '../src/core/log.ts';
import { openFiles } from '../src/core/media/files.ts';
import type { MarkerKind } from '../src/core/restored/markers.ts';
import { bringBack, findGap, type Gap } from '../src/core/restored/restore.ts';
import { systemClock } from '../src/core/time.ts';

/**
 * node scripts/restored.ts        what is missing in the database that was put back
 * node scripts/restored.ts --yes  makes it safe, and then the waiting server begins
 *
 * With --without-files also when the files are lost as well, and nothing says that this database is an old one.
 *
 * See "When a backup is put back" in README.md. Runs next to that server, with the same settings.
 */
const env = readEnv(process.env);
const files = openFiles(env);
const log = createLogger('error');
// What the script does sends no mail to anybody.
const server = createServer({
  env,
  log,
  clock: systemClock,
  steady: systemClock,
  files,
  mail: async () => null,
  maxConnections: 5,
});
const say = (...lines: string[]) => process.stdout.write(`${lines.join('\n')}\n`);
const time = (at: Date) => `${at.toISOString().slice(0, 16).replace('T', ' ')} UTC`;

function describe({ from, until, markers }: Gap): string[] {
  const hours = Math.round((until.getTime() - from.getTime()) / 360_000) / 10;
  const numberOf = (kind: MarkerKind) => markers.filter((marker) => marker.kind === kind).length;
  return [
    `This database is from ${time(from)}. The last one was in use until ${time(until)}, ${hours} hours later.`,
    `In that time ${numberOf('deleted')} accounts were deleted, and ${numberOf('left')} times somebody left a family.`,
  ];
}

try {
  const now = systemClock.now();
  const unknown: Gap = { from: now, until: now, markers: [] };
  const gap = process.argv.includes('--without-files') ? unknown : await findGap({ age: server.age, files });
  if (!gap) {
    say('This database is not an old one: the files do not know a later one. Nothing was done.');
  } else {
    say(
      ...(gap === unknown
        ? ['Nobody knows from when this database is, or what is missing in it.']
        : describe(gap)),
      '',
    );
    if (process.argv.includes('--yes')) {
      // The modules know how to end what is theirs.
      const app = await buildApp(server);
      await bringBack(server, files, gap);
      await app.close();
      say('Done. The server begins within ten seconds, and everybody has to sign in again.');
    } else {
      say(
        'If a later backup exists, put that one back instead. Otherwise this script:',
        '- ends every SOS, trip, siren and question of that time, without a word to anybody',
        '- deletes those accounts again, and takes those people out of their families',
        '- switches off everybody’s position, ends all invitations and signs everybody out',
        '',
        'To go on: node scripts/restored.ts --yes',
      );
    }
  }
} catch (error) {
  process.exitCode = 1;
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\nThe server still lets nobody in.\n`,
  );
} finally {
  await server.ctx.background.idle();
  await server.database.close();
}
