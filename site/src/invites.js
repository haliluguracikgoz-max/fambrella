// Asks the API who invites whom to which family.

import { ask, clip, limiter } from './api.js';

/** A page should not wait longer than this for the names. */
const TIMEOUT = 2500;

export function inviteReader(config, { fetch, now } = {}) {
  const allowed = limiter(now);

  return async function read(code, visitor, lang) {
    if (!config.apiBase || !allowed(visitor)) return { state: 'unknown' };
    const answer = await ask(config, `/invites/${code}`, { fetch, visitor, lang, timeout: TIMEOUT });
    // An error says nothing about the invitation: used, expired, withdrawn and unknown codes all answer { valid: false }.
    if (!answer?.ok) return { state: 'unknown' };

    const invite = answer.data;
    if (invite?.valid === false) return { state: 'invalid' };
    const [familyName, inviterName, memberName] = [clip(invite?.familyName), clip(invite?.inviterName), clip(invite?.memberName)];
    if (invite?.valid !== true || !familyName || !inviterName) return { state: 'unknown' };
    return { state: 'valid', familyName, inviterName, memberName, role: clip(invite.role) };
  };
}
