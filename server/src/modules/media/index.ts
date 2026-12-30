import type { FbModule } from '../../core/ctx.ts';
import { routes } from './routes.ts';

/** Files that people send and look at: photos of a person here, recordings in the chat. */
export const media: FbModule = {
  name: 'media',
  async register(app, ctx) {
    ctx.media.kind('photo', {
      types: ['image/jpeg', 'image/png', 'image/webp'],
      maxBytes: 5 * 1024 * 1024,
      // One's own, and those of everybody one is in a family with.
      async mayRead({ ownerId }, userId) {
        if (ownerId === userId) return true;
        if (!ownerId) return false;
        const [theirs, mine] = [await ctx.access.memberships(ownerId), await ctx.access.memberships(userId)];
        return theirs.some(({ familyId }) => mine.some((member) => member.familyId === familyId));
      },
    });
    await routes(app, ctx);
  },
};
