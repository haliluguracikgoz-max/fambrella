// How the family gets onto a server: it moves in, with days behind it if wanted, or it comes back and catches up.

import { Run } from '../lib/people.mjs';
import { addDays, dayOf, momentOf, ms } from '../lib/time.mjs';
import { ZONE } from './days.mjs';
import { Family } from './home.mjs';
import { Life } from './life.mjs';

/** The family at the door of a server, with the server's clock in hand. */
export async function arrive(api, tell) {
  const run = new Run({ api });
  await run.world.meet();
  return new Family(run, { tell });
}

/**
 * Founds the family at the time the server shows now and lives through everything until `end()`, the moment at which its
 * past is over. Then the clock of the server shows exactly that.
 */
export async function moveIn(family, { tell, end, progress }) {
  const { world } = family.run;
  const from = world.now();
  end ??= () => world.now();
  await family.gather();
  const ticks = await family.furnish(end());
  const life = new Life({ run: family.run, family, tell });
  const first = dayOf(from, ZONE);
  await family.makeUpDoses(momentOf(first, '00:00', ZONE), from);
  life.plan(first);
  for (const { at, actor, tick } of ticks) life.later(at, () => actor.able && tick(life.now()));
  await life.step();
  const past = end() - life.now();
  if (past > ms('2 d')) life.planMistake(addDays(first, 1));
  while (end() - life.now() > ms('2 s')) await life.pass(end() - ms('1 s'), progress);
  if (past > 0) await world.start(end());
  return life;
}

/** Everybody signs in again on the phone they had, and tells what happened since they were last seen. */
export async function comeBack(family, { tell, seen }) {
  const { world } = family.run;
  await family.gather();
  const now = world.now();
  const [today, last] = [dayOf(now, ZONE), dayOf(seen || now, ZONE)];
  const ticks = (await family.furnished()) ? [] : await family.furnish(now); // the last start was stopped too early
  const life = new Life({ run: family.run, family, tell });
  await Promise.all(family.actors.map((actor) => actor.catchUp(seen || now, now)));
  await family.makeUpDoses(seen || momentOf(today, '00:00', ZONE), now);
  if (last < today) await family.lookAhead(addDays(last, 1), today);
  life.plan(today);
  for (const { tick } of ticks) await tick(now);
  return life;
}
