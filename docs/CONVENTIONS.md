# Conventions

Read this before touching the repository. It applies to every contributor, human or agent.

## Where to work

- `main` is integrated by the coordinator only. Everyone else works in a git worktree under `C:\src\fb\<name>` (Git Bash: `/c/src/fb/<name>`) on a branch called `<name>`, commits there, and never pushes, merges, rebases or touches another worktree.
- Only edit the paths you were given. If you need a change elsewhere, make the smallest possible one and list it in your report under "Changes outside my area", or ask for it in the report.
- Never build inside the OneDrive checkout. Long paths are disabled on this PC, so keep paths short.

- Some people work in a worktree the app made inside the OneDrive folder. There, keep `node_modules` and build output out of the checkout: use `C:\src\fb-build\<name>`.

## Names and addresses

- Domain: `fambrella.online` (the owner has it). Website `https://www.fambrella.online`, invites `https://www.fambrella.online/i/<CODE>`, API `https://api.fambrella.online`, map `https://tiles.fambrella.online`, e-mail from `fambrella.online`.
- Every address is read from configuration, never written into code, because the Railway addresses are used until DNS is ready.
- Android application id and iOS bundle id: `online.fambrella.app`. The Wear OS app uses the same id. Kotlin packages start with `online.fambrella`.

## This machine

- Windows 11, Git Bash and PowerShell. 8 cores, 31 GB RAM of which only a few GB are free. No Docker, no local PostgreSQL install, no ffmpeg.
- Every heavy command goes through the machine-wide lock: `bash tool/heavy.sh <slot> <command...>`.
  - `gradle` slot (1 at a time): anything that starts Gradle, including `flutter build` and `flutter run`.
  - `flutter` slot (2 at a time): `flutter test`, `flutter analyze`, `dart analyze`.
  - `node` slot (3 at a time): `npm ci`, `vitest`, `tsc`.
  - `emulator` slot (1 at a time): anything that uses the Android emulator. Hold it only while you use it.
- Java for Gradle: `source tool/env.sh` sets `JAVA_HOME` (the system value is broken), `ANDROID_HOME` and `PATH`.
- Flutter is 3.41.9 at `/c/src/flutter`. Do not upgrade it. Let `flutter pub add` pick versions that fit.
- Stop only processes you started, by their id.

## Public repository

The repository is public while the app is being built.

- Never commit a secret, key, token, keystore, `google-services.json`, `.env`, e-mail address or phone number of a real person, or anything about the owner. Secrets live outside the repository.
- Sample people are fictional: Ayşe, Mehmet, Zeynep, Can, Nermin, Kemal, Elif. Sample phones are `+90 555 000 00 0X`, sample e-mails end in `@example.com`.
- No new outside service. Allowed: Railway, GitHub, Resend, and Firebase Cloud Messaging for push only. Libraries from npm, pub.dev, Maven and Google's Android SDK are fine; prefer few, well-kept ones.

## Commits

- Small, buildable commits with an imperative subject. End every message with:
  `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`
- Git identity is already configured in the repository. Do not change it.

## Server (TypeScript)

- Node 24 LTS in production, ESM, strict TypeScript, no `any` without a comment that says why.
- One folder per feature in `server/src/modules/<feature>/`. Every request body, query and response is described with zod. Time comes from `ctx.clock`, never `Date.now()`, so tests can move the clock.
- Every family route checks membership through the shared helpers. A user must never learn that a family they are not in exists: answer 404.
- Tests use vitest against a real PostgreSQL. Cover the happy path, permissions and the timing rules of each feature.

## App (Dart, Kotlin)

- Feature-first: `app/lib/features/<feature>/`. Shared code only in `app/lib/core` and `app/lib/domain`.
- Riverpod for state, go_router for navigation, the shared `ApiClient` for HTTP. No feature talks to another feature's internals: go through providers in `domain` or a route.
- Every screen handles loading, empty, error and offline states with the shared widgets.
- Native work lives in the plugins under `packages/`, never in `app/android/app/src/main`, so iOS can follow the same shape.
- `dart format` and the analyzer are clean before a commit.

## Language

- The interface ships in Turkish and English. Turkish is written first, by hand, as a Turkish speaker would say it. No string is hard-coded in a widget.
- Strings live in `app/l10n/<feature>_tr.arb` and `<feature>_en.arb`, each key prefixed with the feature name (`medsTitle`). `dart run tool/l10n.dart` in `app/` merges them and generates the Dart code, which is not committed.
- Address the user as "sen". Short, plain, active sentences. A button says what happens: "Siren çal", not "Tamam". An error says what happened and what to do. No exclamation marks in alerts, no jokes in emergencies.

| English | Turkish |
|---|---|
| family / member | aile / üye |
| close contact | yakın |
| emergency contact | acil durum kişisi |
| "How are you?" | "Nasılsın?" |
| "I'm OK" | "İyiyim" |
| "I need help" | "Yardım lazım" |
| siren / play siren | siren / siren çal |
| SOS / silent SOS | SOS / sessiz SOS |
| place, arrival, departure | yer, varış, ayrılış |
| trip | yolculuk |
| safety timer | güvenlik sayacı |
| inactivity | hareketsizlik |
| precise / approximate location | tam konum / yaklaşık konum |
| medication, dose | ilaç, doz |
| health card | sağlık kartı |
| mood | ruh hali |
| shopping list, to-do list | alışveriş listesi, görev listesi |
| appointment, calendar | randevu, takvim |
| big-button mode | büyük butonlu mod |
| protection status | koruma durumu |
| invite, join code | davet, katılma kodu |

## Definition of done

1. The behaviour in `docs/FEATURES.md` for your feature works, including the failure cases.
2. Tests exist and pass; analyzer, formatter and type checker are clean.
3. Every new screen was rendered to an image with the screenshot harness and looked at: Turkish and English, light and dark, 360x800, and text scale 1.3. The owner asked for very high visual quality that is elegant, simple and clear, so judge each picture against `docs/DESIGN.md` and refine it at least twice before reporting.
4. The report says what works and how it was checked, what was not checked, what is missing, and any change needed in someone else's area. Do not claim something works unless you saw it work.
