# API: shared rules and core

Base path `/v1`. JSON in camelCase. Times are ISO 8601 in UTC (`2026-12-30T09:00:00.000Z`), days are `YYYY-MM-DD` in the person's time zone. Ids are UUIDs.

- **Auth**: `Authorization: Bearer <accessToken>`, or `Authorization: Device <deviceToken>` for `/v1/device/*`.
- **Errors**: `{ "error": { "code": "code_expired", "message": "…", "details": {} } }`. `message` is in the caller's language and fit to show. Codes: `invalid_request` 400, `unauthorized` 401, `forbidden` 403, `not_found` 404, `conflict` 409, `gone` 410, `code_invalid` / `code_expired` / `invite_invalid` 422, `plan_required` 402, `rate_limited` 429 (with `details.retryAfterSec`), `mail_unavailable` 503, `internal` 500.
- **Safe to repeat**: a create request may carry its own `id`. Sending it again returns the first result.
- **Several things**: an answer with several things is always `{ "items": [] }`; a shape written as `[…]` in these documents describes the items. Long ones are paged with `?limit=50&before=<cursor>` and add `"nextBefore": null`. A PUT of a whole list takes `{ "items": [] }`. `from` and `to` are days, both included.
- **Answers of writes**: POST, PUT and PATCH answer 200 with the thing they made or changed as GET shows it, also actions such as `POST /timers/:id/extend`. DELETE and calls that leave nothing to show (`leave`, `read`, `logout`) answer 204.
- **Nobody learns what is not for them**: a family the caller is not in answers 404 for everything, and so does an id of another family. What a member may not see of another member (table in `docs/FEATURES.md` 21) answers 403 under `/members/:mid/…`, 404 for a single thing such as `GET /trips/:id`, and is missing from lists, counts, live messages, feed and notifications.

## Sign-in

| Call | Body | Answer |
|---|---|---|
| `POST /auth/otp` | `{email, lang}` | 204 always; `rate_limited` within 60 s |
| `POST /auth/verify` | `{email, code, device: DeviceInfo}` | `AuthResult`. `code_invalid` has `details.triesLeft`; after the fifth wrong try the code is dead, also the right one answers `code_expired` |
| `POST /auth/refresh` | `{refreshToken}` | `{accessToken, accessExpiresAt, refreshToken}` |
| `POST /auth/logout` | `{refreshToken}` | 204, also revokes the device token |

```ts
DeviceInfo  = { installId: uuid, kind: 'phone'|'tablet', platform: 'android'|'ios', model, osVersion, appVersion, lang, timezone }
AuthResult  = { accessToken, accessExpiresAt, refreshToken, deviceId, deviceToken, user: User, isNewUser: boolean }
User        = { id, email, displayName: string|null, phone: string|null, lang, timezone, avatar: Avatar, createdAt }
Avatar      = { photoUrl: string|null }
```

- **Answers get lost.** `verify` with the same code and the same `installId` answers again while the code lives. The previous refresh token works until the new one was used once.
- **The end.** Signing out, `DELETE /me/devices/:id` and deleting the account end the access token at once (401), close `/v1/ws` and the link with 4401 and end the device token. Whoever leaves a family or is removed gets 404 for all of it from that moment, hears nothing more about it on `/v1/ws`, and its waiting envelopes and unused button tokens are void.

## Me

`GET /me` → `{ user, memberships: [{ family: {id, name, plan}, memberId, role }] }` · `PATCH /me` `{displayName?, phone?, lang?, timezone?}` · `PUT /me/photo` (multipart `file`) · `DELETE /me/photo` · `GET /me/devices` · `PATCH /me/devices/:id` `{main: true}` · `DELETE /me/devices/:id` · `GET /me/export` · `DELETE /me` `{confirm: true}`

- `Device = { id, kind, platform, model, appVersion, signedInAt, lastSeenAt, current: boolean, main: boolean }`. The *main* device is the phone signed in on last, a tablet only without a phone, or the one chosen with `PATCH` until the next sign-in. When it changes, all devices of the person get an ordinary notification that names the new one, with the link `/devices`.
- `DELETE /me` answers 409 with `details.families: [{ id, name }]` while the person owns a family with other members: hand it over or delete it first. A family without anybody else goes with the account.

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
| `GET /families/:fid/members/:mid/protection` | self, admin | `{ reportedAt, guards: { <guard>: 'ok'\|'missing'\|'unavailable' }, link: { connected, lastSeenAt } }` of the main device |
| `POST /families/:fid/owner` `{memberId}` | owner | hands over ownership |
| `PUT /families/:fid/members/:mid/close-contacts` `{memberIds}` | self, admin | ordered |
| `GET/PUT …/members/:mid/emergency-contacts` `[{id, name, phone, relation}]` | self, admin, caregiver | also used for SMS |

The owner cannot be removed or get another role, and nobody becomes owner by `PATCH`: 409. `sharingLocked` exists only for *child* and ends with that role. It sets everything the child shares to exact and ends what was set for a while; the child's own `PUT /shares` then answers 403.

```ts
FamilyState = { family: { id, name, plan: 'free'|'plus', planUntil }, me: memberId, members: Member[] }
Member = {
  id, userId: string|null, status: 'active'|'invited', displayName, relation: string|null, role: Role, colorIndex: 0..7,
  phone: string|null,                 // the number set in this family, otherwise the person's own
  avatar: Avatar, simpleMode: boolean, sharingLocked: boolean, sharingLockedBy: memberId|null, closeContactIds: string[], joinedAt,
  presence: Presence | null           // null for invited members
}
Role = 'owner'|'admin'|'adult'|'elder'|'child'|'caregiver'
Presence = {
  state: 'ok'|'low_battery'|'unreachable'|'off'|'sos', lastSeenAt,    // 'sos' only for those who may know of it
  battery: { pct, charging } | null, ringer: 'normal'|'vibrate'|'silent'|null,
  place: { id, name, kind, since } | null      // only if the caller may see the member precisely
}
```

## Invites

| Call | Who | |
|---|---|---|
| `POST /families/:fid/invites` `{role, name?, relation?, email?}` | admin | `Invite`; every role except *owner* and *admin*; with `name` a member with status `invited` is prepared; with `email` the invitation is mailed |
| `GET /families/:fid/invites`, `DELETE /families/:fid/invites/:id` | admin | withdrawing also removes the prepared member |
| `GET /invites/:code` | public, strictly rate limited | `{valid: true, familyName, inviterName, role, memberName}`; used, expired, withdrawn and unknown ones all answer `{valid: false}` and nothing else |
| `POST /invites/:code/accept` `{displayName?, shareWith: 'all'\|memberId[], mode: 'precise'\|'approximate'\|'off'}` | signed in | `FamilyState`; 422 `invite_invalid`; 409 for somebody who is already a member, the invite stays unused |

`Invite = { id, code, url, role, memberId, email, expiresAt, usedAt, createdBy }`. Codes are six characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ`. The code alone is the key: it works with any e-mail address.

Towards the new member everybody starts with exact sharing, or with what they last set for everyone (`PUT /shares`); towards a *caregiver* with `off`. The notification "… aileye katıldı" says in the receiver's text whether the new member now sees their position, with the link `/sharing`.

## Live connection for screens

`GET /v1/ws`, first message `{ "type": "auth", "token": "<accessToken>" }`, answered by `{ "type": "ready" }`. Then the client may send `{type:'watch', familyId, on}` while the map is visible (repeat every 30 s), `{type:'typing', conversationId}`, `{type:'ping'}`. The server sends

```ts
WsEvent = { id, type, familyId, at, data }
```

Types: `family.changed`, `member.changed`, `presence.changed {memberId, presence}`, `location.updated` (one item of `GET /locations`: `{memberId, point, approximate, radiusM}`), `share.changed`, `place.changed`, `place.event`, `trip.changed`, `timer.changed`, `checkin.changed`, `sos.changed`, `siren.changed`, `chat.message {message}`, `chat.status {conversationId, memberId, deliveredUpTo, readUpTo}`, `chat.typing {conversationId, memberId}`, `med.changed`, `calendar.changed`, `list.changed {listId}`, `mood.changed`, `feed.added {entry}`, `notification.added`, `plan.changed`. Unless data is shown it is `{ id, memberId }`: what changed and, if it belongs to a person, whose; the client fetches it. Every message goes only to those who may see the thing itself.

## Feed, notifications, plan

- `GET /families/:fid/feed?memberId=` → `FeedEntry = { id, at, type, actorId, subjectId, data }`, already filtered for the caller. The types are listed below.
- `GET /notifications`, `POST /notifications/read {upTo}`; `GET/PUT /families/:fid/notification-prefs` `{ arrivals, battery, moods, chat, calendar, lists, meds, family: boolean }`. `arrivals` also covers trips, `battery` also phone-off and unreachable, `family` also joining, leaving and an "İyiyim" nobody asked for. SOS, sirens, questions and their answers, safety timers and a new main device have no choice. Reminders of one's own (`reminders`) are not affected.
- `GET /families/:fid/plan` → `{ plan, until, limits: { historyDays }, canManage }`; `POST /billing/google/verify` `{familyId, productId, purchaseToken}`.

### What is in the feed

Only what a family would want to read in the evening. The module that writes an entry names who may see it at that moment, and the feed shows it to them for as long as they are in the family. So an arrival stays hidden from somebody who could not see the person then, and nobody sees what happened before they joined. `data` holds names as they were, so an entry still reads right when the thing is renamed or gone. `subjectId` is the person it is about, `actorId` who did it.

| Type | Data | Who sees it |
|---|---|---|
| `member.joined`, `member.left` | `{ name, role }`; removed when `actorId` is somebody else | family |
| `member.role` | `{ role }` | family |
| `place.added` | `{ placeId, name, kind }` | family |
| `place.arrived`, `place.left` | `{ placeId, name, kind }` | who could see the person exactly |
| `trip.started`, `trip.arrived`, `trip.ended` | `{ tripId, name }` | traveller, followers |
| `checkin.ok` | `{ checkinId, note }`; `checkinId` is null for an "İyiyim" nobody asked for | that one: family; an answer: who asked, was asked or was told |
| `checkin.help` | `{ checkinId, note }` | who asked, was asked or was told |
| `checkin.unanswered` | `{ checkinId, kind, reachable }`, written in step 3 | who asked, was asked or was told; from step 4 on the family |
| `sos.started` | `{ sosId, kind, place }` | family; a silent one only who was meant to get it, and never the person in danger, whose phone somebody else may be holding |
| `sos.ended` | `{ sosId, kind, reason }` | the same |
| `siren.rung` | `{ sirenId, message, answered: boolean }`, one per person, written when it is over | sender, target |
| `timer.alerted`, `timer.done` | `{ timerId, note }`; `done` only after an alert | the person, those who were alerted |
| `phone.off`, `phone.on` | `{ pct }` | family |
| `dose.missed`, `dose.late` | `{ doseId, medId, name, dueAt }` | who may see the medicines |
| `med.low` | `{ medId, name, daysLeft }` | who may see the medicines |
| `mood.set` | `{ day, level, note }`, one per day, changed in place | family |
| `event.added`, `event.changed`, `event.removed` | `{ eventId, title, kind, allDay, startsAt }` | family |
| `list.done` | `{ listId, title, count }`, when the last open item of a shopping list is ticked | family |
| `task.done` | `{ listId, itemId, text }` | family |

Never in the feed: somebody switched sharing on, off or to approximate, messages, low battery, doses taken on time, who looked at whom, changes of settings.

## Development only

Registered only with `APP_ENV=development`; anywhere else they answer 404 like every unknown address. No sign-in. For `tool/sim` and for trying things by hand.

| Call | |
|---|---|
| `GET /dev/mail?to=<address>` | `[{ at, to, kind, subject, text, code }]`, newest first, kept in memory. `kind` is `otp`, `invite` or `sos`; `code` is null unless it is a sign-in code |
| `GET /dev/clock` | `{ now }` |
| `POST /dev/clock` `{ advanceSec }` or `{ to }` | `{ now }`. Moves the clock of the server and plays what lies between: the jobs that become due run one after the other, each with the clock standing at its own time, and the answer comes when all are done. The link and its time limits stay on real time. `to` may lie in the past, for an empty database |
| `POST /dev/plan` `{ familyId, plan, until }` | 204 |
