import { z } from 'zod';
import { FeedEntry } from '../../core/feed.ts';
import { Id, pageOf, PageQuery } from '../../core/shapes.ts';

export const FeedQuery = PageQuery.extend({ memberId: Id.optional() });
export type FeedQuery = z.output<typeof FeedQuery>;

/** `people`: who is mentioned in these entries but has left the family, so that the lines still have a name. */
export const FeedPage = pageOf(FeedEntry).extend({
  people: z.array(z.object({ id: Id, name: z.string(), colorIndex: z.number().int() })),
});
export type FeedPage = z.output<typeof FeedPage>;
