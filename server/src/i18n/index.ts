import type auth from './en/auth.json' with { type: 'json' };
import type calendar from './en/calendar.json' with { type: 'json' };
import type chat from './en/chat.json' with { type: 'json' };
import type checkins from './en/checkins.json' with { type: 'json' };
import type common from './en/common.json' with { type: 'json' };
import type device from './en/device.json' with { type: 'json' };
import type errors from './en/errors.json' with { type: 'json' };
import type families from './en/families.json' with { type: 'json' };
import type feed from './en/feed.json' with { type: 'json' };
import type health from './en/health.json' with { type: 'json' };
import type history from './en/history.json' with { type: 'json' };
import type invites from './en/invites.json' with { type: 'json' };
import type licence from './en/licence.json' with { type: 'json' };
import type lists from './en/lists.json' with { type: 'json' };
import type me from './en/me.json' with { type: 'json' };
import type media from './en/media.json' with { type: 'json' };
import type meds from './en/meds.json' with { type: 'json' };
import type mood from './en/mood.json' with { type: 'json' };
import type notifications from './en/notifications.json' with { type: 'json' };
import type places from './en/places.json' with { type: 'json' };
import type reports from './en/reports.json' with { type: 'json' };
import type review from './en/review.json' with { type: 'json' };
import type safety from './en/safety.json' with { type: 'json' };
import type sharing from './en/sharing.json' with { type: 'json' };
import type sirens from './en/sirens.json' with { type: 'json' };
import type sos from './en/sos.json' with { type: 'json' };
import type timers from './en/timers.json' with { type: 'json' };
import type today from './en/today.json' with { type: 'json' };
import type trips from './en/trips.json' with { type: 'json' };

interface Files {
  auth: typeof auth;
  calendar: typeof calendar;
  chat: typeof chat;
  checkins: typeof checkins;
  common: typeof common;
  device: typeof device;
  errors: typeof errors;
  families: typeof families;
  feed: typeof feed;
  health: typeof health;
  history: typeof history;
  invites: typeof invites;
  licence: typeof licence;
  lists: typeof lists;
  me: typeof me;
  media: typeof media;
  meds: typeof meds;
  mood: typeof mood;
  notifications: typeof notifications;
  places: typeof places;
  reports: typeof reports;
  review: typeof review;
  safety: typeof safety;
  sharing: typeof sharing;
  sirens: typeof sirens;
  sos: typeof sos;
  timers: typeof timers;
  today: typeof today;
  trips: typeof trips;
}

/** `<file>.<key>`, for example `errors.not_found`. Keys that start with `@` describe the text for translators. */
export type TextKey = {
  [File in keyof Files]: `${File}.${Exclude<keyof Files[File] & string, `@${string}`>}`;
}[keyof Files];
