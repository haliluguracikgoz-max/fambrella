# API: shared rules and core

Base path `/v1`. JSON in camelCase. Times are ISO 8601 in UTC (`2026-12-30T09:00:00.000Z`), days are `YYYY-MM-DD` in the person's time zone. Ids are UUIDs.

- **Auth**: `Authorization: Bearer <accessToken>`, or `Authorization: Device <deviceToken>` for `/v1/device/*`.
- **Errors**: `{ "error": { "code": "code_expired", "message": "…", "details": {} } }`. `message` is in the caller's language and fit to show. Codes: `invalid_request` 400, `unauthorized` 401, `forbidden` 403, `not_found` 404, `conflict` 409, `gone` 410, `code_invalid` / `code_expired` / `invite_invalid` 422, `plan_required` 402, `rate_limited` 429 (with `details.retryAfterSec`), `mail_unavailable` 503, `internal` 500.
- **Safe to repeat**: a create request may carry its own `id`. Sending it again returns the first result.
- **Lists**: `?limit=50&before=<cursor>` returns `{ "items": [], "nextBefore": null }`.
- A family the caller is not in answers 404 for everything.

## Sign-in

| Call | Body | Answer |
|---|---|---|
| `POST /auth/otp` | `{email, lang}` | 204 always; `rate_limited` within 60 s |
| `POST /auth/verify` | `{email, code, device: DeviceInfo}` | `AuthResult` |
| `POST /auth/refresh` | `{refreshToken}` | `{accessToken, accessExpiresAt, refreshToken}` |
| `POST /auth/logout` | `{refreshToken}` | 204, also revokes the device token |

```ts
DeviceInfo  = { installId: uuid, platform: 'android'|'ios', model, osVersion, appVersion, lang, timezone }
AuthResult  = { accessToken, accessExpiresAt, refreshToken, deviceId, deviceToken, user: User, isNewUser: boolean }
User        = { id, email, displayName: string|null, phone: string|null, lang, timezone, avatar: Avatar, createdAt }
Avatar      = { photoUrl: string|null }
```

## Me

`GET /me` → `{ user, memberships: [{ family: {id, name, plan}, memberId, role }] }` · `PATCH /me` `{displayName?, phone?, lang?, timezone?}` · `PUT /me/photo` (multipart `file`) · `DELETE /me/photo` · `GET /me/devices` · `DELETE /me/devices/:id` · `GET /me/export` · `DELETE /me` `{confirm: true}`

## Families and members

| Call | Who | |
|---|---|---|
| `POST /families` `{id?, name}` | anyone | `FamilyState`; the caller becomes owner |
| `GET /families/:fid` | member | `FamilyState` |
| `PATCH /families/:fid` `{name}` | admin | |
| `DELETE /families/:fid` | owner | |
| `POST /families/:fid/leave` | member, owner only after handing over | |
| `PATCH /families/:fid/members/:mid` `{displayName?, relation?, colorIndex?, phone?, simpleMode?, role?, sharingLocked?}` | self; admin for others; `role` and `sharingLocked` admin only | `Member` |
| `DELETE /families/:fid/members/:mid` | admin | |
| `POST /families/:fid/owner` `{memberId}` | owner | hands over ownership |
| `PUT /families/:fid/members/:mid/close-contacts` `{memberIds}` | self, admin | ordered |
| `GET/PUT …/members/:mid/emergency-contacts` `[{id, name, phone, relation}]` | self, admin, caregiver | also used for SMS |

```ts
FamilyState = { family: { id, name, plan: 'free'|'plus', planUntil }, me: memberId, members: Member[] }
Member = {
  id, userId: string|null, status: 'active'|'invited', displayName, relation: string|null, role: Role, colorIndex: 0..7,
  phone: string|null, avatar: Avatar, simpleMode: boolean, sharingLocked: boolean, closeContactIds: string[], joinedAt,
  presence: Presence | null           // null for invited members
}
Role = 'owner'|'admin'|'adult'|'elder'|'child'|'caregiver'
Presence = {
  state: 'ok'|'low_battery'|'unreachable'|'off'|'sos', lastSeenAt,
  battery: { pct, charging } | null, ringer: 'normal'|'vibrate'|'silent'|null,
  place: { id, name, kind, since } | null      // only if the caller may see the member precisely
}
```

## Invites

| Call | Who | |
|---|---|---|
| `POST /families/:fid/invites` `{role, name?, relation?, email?}` | admin | `Invite`; with `name` a member with status `invited` is prepared; with `email` the invitation is mailed |
| `GET /families/:fid/invites`, `DELETE /families/:fid/invites/:id` | admin | |
| `GET /invites/:code` | public, strictly rate limited | `{valid, familyName, inviterName, role, memberName}` |
| `POST /invites/:code/accept` `{displayName?, shareWith: 'all'|memberId[], mode: 'precise'|'approximate'|'off'}` | signed in | `FamilyState` |

`Invite = { id, code, url, role, memberId, email, expiresAt, usedAt, createdBy }`. Codes are six characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ`.

## Live connection for screens

`GET /v1/ws`, first message `{ "type": "auth", "token": "<accessToken>" }`, answered by `{ "type": "ready" }`. Then the client may send `{type:'watch', familyId, on}` while the map is visible (repeat every 30 s), `{type:'typing', conversationId}`, `{type:'ping'}`. The server sends

```ts
WsEvent = { id, type, familyId, at, data }
```

Types: `family.changed`, `member.changed`, `presence.changed {memberId, presence}`, `location.updated {memberId, point}`, `share.changed`, `place.changed`, `place.event`, `trip.changed`, `timer.changed`, `checkin.changed`, `sos.changed`, `siren.changed`, `chat.message {message}`, `chat.read`, `chat.typing`, `med.changed`, `calendar.changed`, `list.changed {listId}`, `mood.changed`, `feed.added {entry}`, `notification.added`, `plan.changed`. Unless data is shown, only the id of what changed is sent and the client fetches it.

## Feed, notifications, plan

- `GET /families/:fid/feed` → `FeedEntry = { id, at, type, actorId, subjectId, data }`, already filtered for the caller.
- `GET /notifications`, `POST /notifications/read {upTo}`; `GET/PUT /families/:fid/notification-prefs` `{ arrivals, battery, moods, chat, calendar, lists, meds, family: boolean }`.
- `GET /families/:fid/plan` → `{ plan, until, limits: { historyDays }, canManage }`; `POST /billing/google/verify` `{familyId, productId, purchaseToken}`.
