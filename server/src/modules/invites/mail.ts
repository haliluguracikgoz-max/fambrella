import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Invite } from './shapes.ts';

/** Otherwise one person could use up what we may send in a day, or write to a stranger again and again. */
const PER_SENDER = { max: 10, per: '24h' } as const;
const PER_ADDRESS = { max: 3, per: '24h' } as const;

/** The names are typed by people we do not know, and the mail comes from us: none of them may become a link. */
const withoutLinks = (name: string) => name.replace(/[./:@\\]+(?=\S)/g, ' ');

/** In the language of whoever invites; we know nothing about the other person. */
export async function mailInvite(ctx: Ctx, by: Member, invite: Invite & { email: string }): Promise<void> {
  ctx.limits.take('invites.sender', by.userId, PER_SENDER);
  ctx.limits.take('invites.address', invite.email, PER_ADDRESS);
  const name = withoutLinks(by.displayName);
  await ctx.mailer.send({
    kind: 'invite',
    to: invite.email,
    reader: by,
    key: `invite:${invite.id}`,
    subject: { key: 'invites.mailTitle', params: { name } },
    preview: { key: 'invites.mailPreview' },
    title: { key: 'invites.mailTitle', params: { name } },
    paragraphs: [
      { key: 'invites.mailBody', params: { name } },
      { key: 'invites.mailCode', params: { code: invite.code } },
    ],
    button: { label: { key: 'invites.mailButton' }, url: invite.url },
    notes: [{ key: 'invites.mailNote' }],
  });
}
