// Deletes an account without the app. A code sent to the address proves whose account it is, see `POST /auth/delete` in
// docs/api/core.md. What was typed travels from step to step in the form itself, so nothing has to be kept here.

import { ask, clip, limiter } from './api.js';

const TIMEOUT = 12_000;
/** The API sends one address a code at most every sixty seconds. */
const PAUSE = 60;

const isAddress = (text) => text.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

/** The digits of a code, however they were typed: with spaces, or on an Arabic keyboard. */
export function readDigits(text) {
  return text.replace(/[٠-٩۰-۹]/g, (digit) => digit.charCodeAt(0) & 15).replace(/[\s-]/g, '');
}

/**
 * Takes one step. `form` holds what was sent: `email`, then also `code`, and `families` once their owner agreed that they
 * go too. The answer names the page to show next: 'address', 'code', 'families' or 'done', with an `error` if something
 * was wrong.
 */
export function accountDeleter(config, { fetch, now } = {}) {
  const allowed = limiter(now);

  return async function step(form, visitor, lang) {
    const email = (form.get('email') ?? '').trim();
    if (!isAddress(email)) return { step: 'address', email: email.slice(0, 254), error: 'email' };
    const say = (step, more) => ({ step, email, ...more });
    const call = (path, body) => ask(config, path, { fetch, body, visitor, lang, timeout: TIMEOUT });
    const wantsCode = !form.has('code');
    if (!allowed(visitor)) return say(wantsCode ? 'address' : 'code', { error: 'wait' });

    if (wantsCode) {
      const answer = await call('/auth/otp', { email, lang });
      if (answer?.ok) return say('code');
      if (answer?.error.code === 'rate_limited') {
        const left = answer.error.details?.retryAfterSec;
        // Very many codes in one day, to this address or from this network: none was sent.
        if (!(left <= PAUSE)) return say('address', { error: 'often' });
        // The last code is less than a minute old and still works. In its first seconds this was only a second click.
        return say('code', left <= PAUSE - 10 && { error: 'wait' });
      }
      return say('address', { error: answer?.error.code === 'invalid_request' ? 'email' : 'down' });
    }

    const digits = readDigits(form.get('code'));
    if (!/^\d{6}$/.test(digits)) return say('code', { error: 'code' });
    const families = form.get('families') === 'delete';
    const answer = await call('/auth/delete', { email, code: digits, ...(families && { families: 'delete' }) });
    if (answer?.ok) return say('done');

    const details = answer?.error.details;
    switch (answer?.error.code) {
      case 'code_invalid':
        return details?.triesLeft === 0 ? say('code', { error: 'expired' }) : say('code', { error: 'code', left: Number.parseInt(details?.triesLeft, 10) || null });
      case 'code_expired':
        return say('code', { error: 'expired' });
      case 'rate_limited':
        return say('code', { error: details?.retryAfterSec <= PAUSE ? 'wait' : 'often' });
      case 'conflict': {
        const names = (Array.isArray(details?.families) ? details.families : []).map((family) => clip(family?.name)).filter(Boolean);
        if (names.length > 0 && !families) return say('families', { digits, families: names });
      }
    }
    return say('code', { error: 'down' });
  };
}
