# Who builds what

Each slice owns whole folders, on the server and in the app, so that everybody can work at once. A slice is finished when the numbered features in `docs/FEATURES.md` work as described there, including the failure cases, and `docs/CONVENTIONS.md` "Definition of done" is met.

For a feature `x`, its owner owns `server/src/modules/x/`, `server/src/db/schema/x.ts`, `server/src/i18n/*/x.json`, `app/lib/features/x/`, `app/l10n/x_*.arb`, `app/test/features/x/`. Modules talk through the bus, `ctx` and the feature registry, never through each other's files.

| Slice | Branch | Features | Server modules | App features |
|---|---|---|---|---|
| Sign-in and family | `f-family` | 21 (roles), 23, sign-in, account | `auth`, `me`, `families`, `invites`, `licence` | `auth`, `onboarding`, `family`, `settings`, `plan` |
| Map | `f-map` | 1, 9, 11 | `sharing`, `history` | `home`, `sharing`, `history` |
| Places and trips | `f-places` | 8, 12 | `places`, `trips` | `places`, `trips` |
| Emergencies | `f-sos` | 3, 5, 14, 15, 17 (server and screens) | `sos`, `sirens` | `sos`, `siren` |
| Safety | `f-safety` | 6, 7, 10, 13, "Koruma durumu" | `checkins`, `safety`, `timers` | `checkins`, `safety`, `timers`, `protection` |
| Health | `f-health` | 2, 16 | `meds`, `health` | `meds`, `health` |
| Chat | `f-chat` | 4, report and block | `chat`, `media`, `reports` | `chat` |
| Calendar and lists | `f-plan` | 18, 19 | `calendar`, `lists` | `calendar`, `lists` |
| Everyday | `f-daily` | 20, 21 (big buttons), Bugün, Akış | `mood`, `feed`, `today` | `mood`, `simple`, `today`, `feed` |
| Phone: location | `n-location` | 1, 6, 8, 10, 14 (on the phone) | - | `packages/fb_location` |
| Phone: alerts | `n-alert` | 3, 5, 14, 15, 16, 17 (on the phone) | - | `packages/fb_alert` |
| Phone: widgets and watch link | `n-widget` | 22 | - | `packages/fb_widget`, `packages/fb_wear` |

After these: joining everything, one writer per language, the family simulator and end-to-end tests, a security review, a design review, battery and speed, release.

## Rules that keep the pieces fitting

1. The contract in `docs/api/` is the meeting point. If it is wrong or incomplete, change it in your branch in the smallest way and name the change first in your report.
2. An event that another slice needs is declared by the module that sends it and is already in the skeleton. Do not rename it.
3. Shared widgets and core code belong to the foundation. If you miss something, build it inside your feature and say in the report that it should move to core. Fix a real bug in core with a test and name it in the report.
4. Everything is shown with the fictional family of the screenshot harness.
5. Never weaken a permission or visibility check to make a test pass.
