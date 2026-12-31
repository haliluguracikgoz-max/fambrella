/**
 * What somebody can still call when their licence has ended. The rest answers 402 `licence_required`, and a new route
 * does so by itself. A test calls every route there is and compares it with this list.
 *
 * - `always`: what the account and the law need, and what a phone needs to know that it is off and when it is not.
 * - `alarm`: an emergency, one's own or somebody else's. Closed with `LICENCE_ALARMS=closed`, but never in the middle.
 * - `running`: what had begun before the end goes on to its own end. Nothing new can be started with it.
 */
export type Opening = 'always' | 'alarm' | 'running';

const FAMILY = '/v1/families/:fid';
const OPEN: Record<Opening, string[]> = {
  always: [
    'GET /v1/me',
    'PATCH /v1/me',
    'DELETE /v1/me',
    'GET /v1/me/licence',
    'POST /v1/me/licence/refresh',
    'GET /v1/me/export',
    'PUT /v1/me/consents/:kind',
    'GET /v1/me/devices',
    'DELETE /v1/me/devices',
    'DELETE /v1/me/devices/:id',
    // To leave a family, to hand it over or to delete it: whoever owns one can only then delete their account.
    `GET ${FAMILY}`,
    `DELETE ${FAMILY}`,
    `POST ${FAMILY}/leave`,
    `POST ${FAMILY}/owner`,
    // Whoever no longer wants to be seen can say so at any time.
    `GET ${FAMILY}/shares`,
    `PUT ${FAMILY}/shares`,
    `PUT ${FAMILY}/shares/:memberId`,
    'GET /v1/device/config',
    'POST /v1/device/heartbeat',
    'POST /v1/device/receipts',
    'GET /v1/device/envelopes',
    // A phone throws away what we refuse, and a button may say that somebody needs help. See `core/actions.ts`.
    'POST /v1/device/actions',
  ],
  alarm: [
    'POST /v1/device/sos',
    'POST /v1/device/sos/:id/end',
    'POST /v1/device/locations',
    'GET /v1/me/sos',
    'GET /v1/me/sos/:id',
    'GET /v1/me/timers/:id',
    `POST ${FAMILY}/sos/:id/respond`,
    `POST ${FAMILY}/sos/:id/end`,
    `GET ${FAMILY}/members/:mid/silent-sos`,
    `PUT ${FAMILY}/members/:mid/silent-sos`,
    // The names of those outside the family who can get it. To change them is not open.
    `GET ${FAMILY}/members/:mid/emergency-contacts`,
    `GET ${FAMILY}/sirens`,
    `POST ${FAMILY}/sirens/:id/stop`,
    // The last step of an alarm leads here.
    `GET ${FAMILY}/checkins/:id`,
    `POST ${FAMILY}/checkins/:id/settle`,
    `GET ${FAMILY}/timers/:id`,
  ],
  running: [
    `GET ${FAMILY}/checkins`,
    `POST ${FAMILY}/checkins/:id/answer`,
    `POST ${FAMILY}/checkins/:id/cancel`,
    `POST ${FAMILY}/ok`,
    'POST /v1/device/ok',
    'GET /v1/me/timers',
    'POST /v1/me/timers/:id/done',
    'POST /v1/me/timers/:id/cancel',
    'POST /v1/me/timers/:id/extend',
    `GET ${FAMILY}/timers`,
    `POST ${FAMILY}/timers/:id/extend`,
    `POST ${FAMILY}/timers/:id/done`,
    `POST ${FAMILY}/timers/:id/cancel`,
    `GET ${FAMILY}/trips`,
    `GET ${FAMILY}/trips/:id`,
    `GET ${FAMILY}/trips/:id/way`,
    `POST ${FAMILY}/trips/:id/end`,
    'POST /v1/device/geofence',
    'POST /v1/device/power-off',
    'POST /v1/device/pause',
    'POST /v1/device/activity',
  ],
};

/** By method and address, as Fastify names them. */
export const OPENINGS: ReadonlyMap<string, Opening> = new Map(
  (Object.keys(OPEN) as Opening[]).flatMap((opening) => OPEN[opening].map((route) => [route, opening])),
);

/** Buttons that still do something then: whatever belongs to an alarm, and "that was not me" after a sign-in. */
export const isOpenButton = (action: string): boolean =>
  ['sos.', 'siren.', 'checkin.', 'timer.', 'device.'].some((kind) => action.startsWith(kind));
