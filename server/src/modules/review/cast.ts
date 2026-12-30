import { eq, inArray } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { namedId } from '../../core/crypto.ts';
import { users } from '../../db/schema/index.ts';

/**
 * Who and what belongs to one of the `REVIEW_ACCOUNTS`. All ids come from its address. So a phone that stayed signed in
 * still works when the family was set up again, and none of this can ever mean another family.
 */
export interface Cast {
  /** Of the account. */
  address: string;
  familyId: string;
  /** The member the testers are. */
  kateId: string;
  /** The simulated one. */
  tomId: string;
  tom: { email: string; installId: string };
  homeId: string;
  libraryId: string;
  /** For anything else with a name of its own. */
  id: (what: string) => string;
}

const NAMES = 'b4c0a6de-52f7-4d0b-8a31-6e9f27c1d583';

function castOf(address: string): Cast {
  const id = (what: string) => namedId(NAMES, `${address} ${what}`);
  return {
    address,
    familyId: id('family'),
    kateId: id('Kate'),
    tomId: id('Tom'),
    tom: { email: `tom.${address}`, installId: id('phone of Tom') },
    homeId: id('Home'),
    libraryId: id('Library'),
    id,
  };
}

export interface Casts {
  /** By the address, which has to be one of `REVIEW_ACCOUNTS`: a job may be older than that setting. */
  at(address: string): Cast | undefined;
  /** By the id of the family. Asked for every message anybody writes, so it needs no question to the database. */
  in(familyId: string): Cast | undefined;
  /** By the user id of the account. Asked for everybody who does anything, so it is answered from memory. */
  of(userId: string): Promise<Cast | undefined>;
  /** This person has just signed in. */
  meet(userId: string): Promise<Cast | undefined>;
}

export function createCasts(ctx: Ctx): Casts {
  const casts = new Map(ctx.env.REVIEW_ACCOUNTS.map(({ email }) => [email, castOf(email)]));
  const families = new Map([...casts.values()].map((cast) => [cast.familyId, cast]));
  let known: Promise<Map<string, Cast>> | undefined;

  const read = async () => {
    const addresses = [...casts.keys()];
    const found = new Map<string, Cast>();
    if (addresses.length === 0) return found;
    const rows = await ctx.db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(inArray(users.email, addresses));
    for (const { id, email } of rows) {
      const cast = casts.get(email);
      if (cast) found.set(id, cast);
    }
    return found;
  };
  const everybody = (): Promise<Map<string, Cast>> => {
    known ??= read().catch((error: unknown) => {
      known = undefined;
      throw error;
    });
    return known;
  };
  return {
    at: (address) => casts.get(address),
    in: (familyId) => families.get(familyId),
    of: async (userId) => (await everybody()).get(userId),
    async meet(userId) {
      const [user] = await ctx.db.select({ email: users.email }).from(users).where(eq(users.id, userId));
      const cast = user && casts.get(user.email);
      if (cast) (await everybody()).set(userId, cast);
      return cast;
    },
  };
}
