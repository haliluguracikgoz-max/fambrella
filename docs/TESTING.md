# Testing from the outside

`tool/sim/` proves the 23 features the way a family would notice them: virtual phones that speak `docs/api/`, nothing else. How to run it is described here once the tools exist; the first result of reading the contract word by word is below.

## Contract questions

Found by turning every sentence of `docs/FEATURES.md` into a call and an expectation (documents at `eda03af`). Each one comes with the smallest fix. Until it is decided, the tests expect the proposed answer. Decided ones move into the contract and disappear from this list.

### A. Decide first: several slices meet here

**A1. Who may *see* what.** The role table (21) only says who may *edit*. Nothing says who may see another person's medicines, health card, safety settings, trips, timers or open questions.
→ A second table in FEATURES 21. Everybody else gets 403 on `/members/:mid/…` and finds nothing in lists, events, feed, Bugün and notifications.

| | seen by |
|---|---|
| medicines, doses | the person, admins, caregivers, the person's close contacts |
| health card, emergency contacts | the person, admins, caregivers |
| safety settings, protection | the person, admins |
| trips | the traveller and the followers |
| timers | the person; the people to alert, once it was alerted |
| questions | who asked, who was asked, and whoever was told in step 3 or 4 |
| sirens | the sender and the targets |
| SOS, places, calendar, lists, moods, battery and state | the whole family |

**A2. Critical alerts without a type.** FEATURES defines *critical* as sound and full screen even on silent, and promises it for "Yardım lazım" (7) and the safety timer (13). `device.md` knows only `siren.start`, `sos.start`, `checkin.ask` and `timer.due`; "everything else is an ordinary notification", so those two would stay silent on a silent phone.
→ Under the type table: "Any other envelope with `priority: 'critical'` is shown like `sos.start`: alarm channel, full screen, made of `notify`." Critical are SOS, siren, "Yardım lazım", the alert of a timer, `timer.due` and `checkin.ask` level 2. Steps 3 and 4 of an unanswered question are `high`.

**A3. An arrival reveals the exact position.** 8 says "only visible people can be followed", and *visible* includes approximate sharing.
→ "Only people whose exact position I may see." The same for `place.event`, `/place-events`, feed entries about places, `summary.placeName`, and the last place in the phone-off message (10): the message goes out without the place to somebody who may not see it.

**A4. Approximate can be narrowed down.** ARCHITECTURE uses a secret grid offset *per pair*. Two viewers who compare their circles, or one person with two accounts, cut them down (five viewers: to about a tenth of the area).
→ One secret offset per person *located*, the same circle for everybody who sees them approximately.

**A5. What an approximate point contains.** `LocPoint` has accuracy, speed, heading, altitude, motion and source; `location.updated {memberId, point}` does not even say that the point is approximate.
→ `location.updated` carries one item of `GET /locations` (`{memberId, point, approximate, radiusM}`). For an approximate one `point` has only `at` and the centre; `accuracy` equals `radiusM`, speed, heading and altitude are null, motion is `unknown`, source is `moving`.

**A6. "Koruma durumu" of the others.** "Admins see it for members too", but `protection` only travels up (`hello`, `heartbeat`). No call returns it.
→ `GET /families/:fid/members/:mid/protection` → `{ reportedAt, guards: { <guard>: 'ok'|'missing'|'unavailable' }, link: { connected, lastSeenAt } }`, for the person and admins. `hello` and `heartbeat` send the three states instead of booleans: a tablet without SMS is not a fault.

**A7. Two phones of one person.** Both get `tracking.enabled`. With a tablet at home the marker jumps between home and the street, the tablet's flat battery alarms the family, and its silence or its activity falsifies 6 and 10.
→ One *main* device per person: the last one signed in on, changeable (`GET /me/devices` → `main`, `PATCH /me/devices/:id {main: true}`). Position, battery, phone-off, unreachable and inactivity come from it alone; the others get `tracking.enabled: false`. Alerts, questions and sirens go to all, and an answer on one sends `cancel` or `siren.stop` to the others.

**A8. One phone, two families.** `DeviceConfig` has one value for `inactivity`, `crash`, `battery.alertPct`, `healthCard` and `summary`, while the settings hang on the member.
→ The more careful one wins: enabled if enabled in any family, the higher `alertPct` and sensitivity. `healthCard`: the one with `showOnLockScreen` that was changed last. `summary`: the family joined first. An SOS, "İyiyim", battery and phone-off go to all families.

**A9. What ends a question.** 6: "Any activity or answer ends it"; 7 runs "through the same steps". Then unlocking the phone would answer "Nasılsın?".
→ Activity ends only `inactivity`. `ask` and `trip_late` end by an answer.

**A10. Times of the escalation.** `escalation { louderMin, closeMin, familyMin }`: counted from the question or from the step before?
→ All from the first question: 5, 10, 20.

**A11. Lost answers while signing in.** The refresh token rotates. When the answer to `/auth/refresh` is lost, the app holds only the old one and is signed out, against "the phone stays signed in".
→ The previous refresh token stays valid until the new one has been used once. `/auth/verify` with the same code and the same `installId` answers again while the code lives.

**A12. "Ertele (10 dk)" has no button kind.** It must work without internet, but `Action` has only `server`, `link` and `dial`, and native code drops unknown kinds.
→ `{ id, label, kind: 'snooze', minutes: 10 }`, handled on the phone alone. It does not move the 30 minutes after which a dose is missed.

**A13. Native code cannot ask "Nasılsın?".** The watch sends `/ask {memberId}` and the phone answers without Flutter, so only with the device token. No `/device/…` call asks a question.
→ `POST /device/checkins { id, memberIds }` → `{ items: Checkin[] }`.

**A14. Silent SOS** (15) needs four sentences in `device.md`:
→ `sos.start` of kind `silent` has `phone: null` and no `dial` button, because "Ara" contradicts "arama". While it lives, the server sends the person's phones only `config.changed`, `live.*`, `sos.reach` and `cancel`; ordinary notifications wait until it is over, a siren gets `not_allowed`. The person gets no copy of the e-mail (their phone would announce it). The ongoing notification does not change: no "canlı izleniyor", same number of people.

**A15. "Delivered" and the shapes of the chat.** Conversation and message have no shape, and "delivered" (4) has no field and no event.
→ `Conversation = { id, kind: 'family'|'direct', memberIds, last: Message|null, unread, muted }`; `Message = { id, conversationId, fromId, kind, body, voice, at, deletedAt, deliveredTo: memberId[], readBy: memberId[] }`. The receipt `delivered` of the envelope, or the arrival over `/v1/ws`, sets `deliveredTo`; the event `chat.read` becomes `chat.status { conversationId, memberId, deliveredUpTo, readUpTo }`. A deleted message comes again as `chat.message` with `deletedAt` and without content. A new member does not get what was written before they joined.

**A16. One rule for shapes.** Some lists are printed as `[…]`, some as `{items}`, most not at all; answers of writes and the data of events are left open.
→ In `core.md`: every GET of several things answers `{ items: […] }`, paged ones add `nextBefore`, and a PUT of a whole list takes `{ items: […] }`. POST, PUT and PATCH answer 200 with the thing as GET shows it, DELETE and pure actions 204. `from` and `to` are days, both included. An event without documented data carries `{ id }`.

**A17. Signed out, removed, left.** An access token lives 30 minutes; nothing says what it can still do.
→ After sign-out, `DELETE /me/devices/:id` or deletion of the account it is refused at once (401), and `/v1/ws` and the link close with 4401. After leaving or being removed from a family everything of that family answers 404 from that moment, `/v1/ws` stays silent about it, and waiting envelopes and unused button tokens of it are void. A button token only works from a phone of the person it was made for.

### B. One slice, but the documents allow two answers

| | Where | Open | Proposed |
|---|---|---|---|
| B1 | Signing in | "or an admin removes the device": there is no such call, and an admin of one family should not end a session that serves another | FEATURES: "until the person signs out or removes the device from the list of their devices" |
| B2 | Signing in | answer after the fifth wrong try | `code_invalid` with `details.triesLeft`; after the fifth `code_expired`, also for the right code |
| B3 | 1 | what existing members share with a newcomer | exact, unless somebody has set "everyone" (`PUT /shares`) to something else: then that |
| B4 | 1 | "and by whom" a child is locked: only `locked: boolean` | `lockedBy: memberId` or null, in `Share` items and `Member`. Locking sets all directions of the child to exact and ends timed ones; the child's `PUT /shares` answers 403. Only for *child*, falls with the role |
| B5 | 1 | after switching sharing on again, is the newest point shown even if it was recorded while it was off? | no: the newest one the viewer was allowed to see when it was recorded, otherwise `no_data` |
| B6 | 1 | both sides are off: `me` or `them` | `me`, because that is what the caller can change |
| B7 | 1 | whom `viewerCount` counts | everybody who can see the position now, also approximately and through an SOS (not a silent one), trip or timer |
| B8 | 2 | when a dose counts as `late` | taken more than 30 min after its time |
| B9 | 3 | who repeats, and when | the server, with the same `sirenId`, 120 and 240 s after the first `siren.start` |
| B10 | 3 | "if nobody answered" with several targets | each phone for itself: one answer does not silence the others |
| B11 | 3 | the sixth siren within an hour, with several targets | 429 when it hits every target; otherwise those get the state `limited`, the others ring |
| B12 | 3, 21 | "family adults" for a child | owner, admin, adult, elder, caregiver; other children answer `not_allowed` |
| B13 | 3 | the phone can report `answered` as a receipt and can press `answerToken`: which one counts? | either is enough, both together are one answer |
| B14 | 5 | `sos.reach` has reached and coming, but the person shall also see who has *seen* it | add `seen: memberId[]` |
| B15 | 5 | "name, place": `sos.start` has only the point | add `place: string` or null |
| B16 | 5 | answer of `POST /device/sos` for somebody in two families | `{ items: Sos[] }`, each with its `familyId`; `point` and `note` may be null |
| B17 | 5, 15 | the watch turns a running silent SOS into a loud one by sending the same id with `kind: 'sos'` | the family is alerted again with the new kind. Loud never becomes silent |
| B18 | 5 | point and track after the end | stay readable like history for those who could see them; nothing new is added |
| B19 | 6 | does the night count towards the 4 h? | no, only time inside the window: the first question comes at 13:00 at the earliest |
| B20 | 6, 10 | phone without connection | no inactivity question is started; 10 applies. If it becomes unreachable while a question is open, steps 3 and 4 say so and `Checkin` has `reachable: false` |
| B21 | 7 | two people ask the same person, or one asks twice | one question; `Checkin.fromIds: memberId[]`, each of them gets the answer. `POST /checkins` answers `{ items: Checkin[] }`, one per person |
| B22 | 9 | `tSec`, and the zone of `day` | Unix seconds; the zone of the person located |
| B23 | 9 | a day outside the plan: 402 or `limitedByPlan`? | 200 with empty lists, `limitedByPlan: true` and `availableFrom`. 402 is not used here |
| B24 | 9, 11 | parts of the day shared approximately | not part of the history, because distances and stays would give the place away |
| B25 | 10 | "told if they asked for that" is a wish of the contact; `unreachable.tellClose` is a setting of the person watched | FEATURES: "close contacts are told if that is switched on for the person" (off by default) |
| B26 | 12 | 15 min later than what? | than `dueAt`; without one, than the first `etaAt`. `status=active` includes `late` |
| B27 | 13 | the warning 2 min before the end | two reminders of kind `timer` in the configuration, for the warning and for the end (same tag as `timer.due`), so that both ring without internet |
| B28 | 13 | the alert to the chosen people has no type and nowhere for the position; how it ends | type `timer.alert { timerId, memberId, name, phone, point, place }`; "İyiyim" (`done`) also ends an alerted timer and tells those who were alerted |
| B29 | 16 | `HealthCard` in the configuration has no shape | `{ name, birthDate, bloodType, allergies, conditions, notes, medicines: [{ name, dose }], contacts: [{ name, phone, relation }] }` |
| B30 | 18 | time zone of an event, days of an all-day event | `timezone` in the event (the creator's by default); an all-day event has days (`YYYY-MM-DD`) in `startsAt` and `endsAt` |
| B31 | 18 | an occurrence of a repeated event, and changing only that one | `GET /events` items carry `eventId` and `occurrence` (the original start); `PATCH` and `DELETE` take `?scope=one` or `following` with `&occurrence=`; default all |
| B32 | 18 | reminders when none are given; "the people involved" when nobody is named | the server fills in 1440 and 60 for an appointment; nobody named means the creator |
| B33 | 18, 21 | who may change an event of somebody else | who made it, who is involved, admins, caregivers |
| B34 | 19 | an old offline change must not undo a newer one | optional `at` in `PATCH` and `DELETE` of an item; per field the later `at` wins |
| B35 | 21 | the owner in `PATCH role` and `DELETE member` | refused with 409; *owner* changes only through `POST …/owner` |
| B36 | 23 | used, expired and withdrawn invites | `GET /invites/:code` answers 200 `{ valid: false }` without any name; accepting answers 422 `invite_invalid` |
| B37 | 23 | an invite sent to one address, opened with another | works: the code is the key. Somebody who is already a member gets 409 and the invite stays unused |
| B38 | 23 | withdrawing an invite with a prepared name | removes the prepared member too |
| B39 | Account | `DELETE /me` by the owner of a family with others | 409 until the ownership is handed over; a family without anybody else is deleted |
| B40 | Feed | types are nowhere listed, but app and server both need them | a table in `core.md` that every module adds its lines to: type, data, who sees it |
| B41 | Notifications | which choice silences what | `battery` also covers phone-off and unreachable, `family` also "İyiyim" and joining; SOS, siren, questions and timers have none |
| B42 | Device | a phone whose clock is ahead sends positions from the future, and the map stays on them | `at` more than 2 min ahead of the server counts as now |
| B43 | Member | `Member.phone` and `User.phone` | the member's own number if one is set, otherwise the user's |

### C. Needed to test at all, in development only

Three calls that exist only with `APP_ENV=development` and answer 404 otherwise.

1. **`GET /v1/dev/mail?to=<address>`** → `{ items: [{ at, to, kind: 'otp'|'invite'|'sos'|…, subject, text, code }] }`, newest first, kept in memory. Sign-in codes, invitations and SOS e-mails can only be proven with it, and no code or address has to be written to the log any more ("the log never contains … e-mail addresses").
2. **`POST /v1/dev/clock { advanceSec }`** → `{ now }`. Moves `ctx.clock` and plays what lies between: the due jobs one after the other, each with the clock standing at its own time, and answers when all are done. Open links are not touched: pings, receipts and the 10-second rule stay on real time. `{ to: <ISO> }` sets it, also into the past, for an empty database: the simulator lays down a week of family life with it. `GET` → `{ now }`. With this no short times are needed anywhere, and the real ones are what is tested.
3. **`POST /v1/dev/plan { familyId, plan, until }`**: only Google can make a purchase token, so the paid plan (9) cannot be reached otherwise.

Limits per address on the internet need no exception: the test server runs with `CLIENT_IP_HEADER=x-real-ip` and every virtual phone sends its own.
