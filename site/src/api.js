// What this website asks the API: who invites whom, and to delete an account. Both are personal, so nothing is kept,
// cached or logged here.

const WINDOW = 60_000;
const LIMIT = 12;

/** True as long as one visitor has asked fewer than twelve times within a minute. */
export function limiter(now = Date.now) {
  const seen = new Map();
  return (visitor) => {
    const since = now() - WINDOW;
    if (seen.size > 5000) for (const [key, times] of seen) if (times.at(-1) < since) seen.delete(key);
    const times = (seen.get(visitor) ?? []).filter((time) => time > since);
    if (times.length >= LIMIT) return false;
    times.push(now());
    seen.set(visitor, times);
    return true;
  };
}

/** Returns { ok, data, error } or null when the API did not answer. `error` has the code and details of docs/api/core.md. */
export async function ask(config, path, { fetch = globalThis.fetch, body, visitor, lang, timeout }) {
  if (!config.apiBase) return null;
  try {
    const answer = await fetch(`${config.apiBase}/v1${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        accept: 'application/json',
        'accept-language': lang,
        ...(body && { 'content-type': 'application/json' }),
        // The API limits how often one address may ask. It must see the visitor's address, not ours.
        ...(visitor && { 'x-real-ip': visitor }),
      },
      ...(body && { body: JSON.stringify(body) }),
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    });
    const text = await answer.text();
    const data = text ? JSON.parse(text) : null;
    // While the API is down, Railway answers 404 in its place. Only the API's own errors have a code inside `error`.
    const error = typeof data?.error?.code === 'string' ? data.error : null;
    return answer.ok || error ? { ok: answer.ok, data, error } : null;
  } catch {
    return null;
  }
}

/** A name from the API: one line, not too long, or nothing. */
export const clip = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 60) : '');
