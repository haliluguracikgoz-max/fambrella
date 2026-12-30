// Everything that differs between places comes from the environment. Nothing here is secret, but the name and address of
// the data controller are personal, so they are never written into the repository.

import { SWITCHES } from './switches.js';

export const APP_ID = 'online.fambrella.app';

function url(value, name) {
  if (!value?.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (!/^https?:$/.test(parsed.protocol)) throw new Error('not http');
    return parsed.href.replace(/\/+$/, '');
  } catch {
    console.warn(`[config] ${name} is not a web address and is ignored`);
    return null;
  }
}

/** Accepts fingerprints with or without colons, separated by commas or spaces. */
export function fingerprints(value) {
  const found = [];
  for (const part of (value ?? '').split(/[\s,;]+/).filter(Boolean)) {
    const hex = part.replaceAll(':', '').toUpperCase();
    if (/^[0-9A-F]{64}$/.test(hex)) found.push(hex.match(/../g).join(':'));
    else console.warn('[config] ASSETLINKS_SHA256 holds something that is not a SHA-256 fingerprint; it is ignored');
  }
  return [...new Set(found)];
}

export function readConfig(env = process.env) {
  const port = Number.parseInt(env.PORT ?? '', 10) || 4173;
  const publicUrl =
    url(env.PUBLIC_URL, 'PUBLIC_URL') ??
    (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${port}`);
  const team = env.APPLE_TEAM_ID?.trim().toUpperCase() ?? '';
  return {
    port,
    publicUrl,
    host: new URL(publicUrl).host,
    /** The address on railway.app is only for the time before the domain is ready, so search engines stay out. */
    temporary: /\.up\.railway\.app$/.test(new URL(publicUrl).hostname),
    apiBase: url(env.API_BASE, 'API_BASE'),
    playUrl: url(env.PLAY_URL, 'PLAY_URL'),
    fingerprints: fingerprints(env.ASSETLINKS_SHA256),
    appleTeamId: /^[A-Z0-9]{10}$/.test(team) ? team : null,
    support: env.SUPPORT_EMAIL?.trim() || 'support@fambrella.online',
    /** What the released build of the app contains: everything, unless a variable takes it away. The same defaults as in the app and the API. */
    has: Object.fromEntries(Object.entries(SWITCHES).map(([name, variable]) => [name, !/^(false|closed)$/i.test(env[variable]?.trim() ?? '')])),
    controller: {
      name: env.CONTROLLER_NAME?.trim() || null,
      address: env.CONTROLLER_ADDRESS?.trim() || null,
    },
  };
}
