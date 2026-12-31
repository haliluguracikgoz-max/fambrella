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
- **Whole suites run on GitHub, not here**: `bash tool/check.sh server|app|all [shots]` sends your last commit to a clean machine, waits, prints what failed and takes 2 to 4 minutes (types, lint, format, every test; `shots` brings the pictures back). It pushes to `check/<branch>/…` and removes that branch again; it is the only push a slice makes. The repository is public, so commit only what may be seen. The branch must contain the workflow, so merge `main` first.
- Here you run only the test files you are working on, Android builds and the virtual phone, all through the machine-wide lock: `bash tool/heavy.sh <slot> <command...>`.
  - `gradle` slot (1 at a time): anything that starts Gradle, including `flutter build` and `flutter run`.
  - `flutter` slot (2 at a time): `flutter test`, `flutter analyze`, `dart analyze`.
  - `node` slot (3 at a time): `npm ci`, `vitest`, `tsc`.
  - `emulator` slot (1 at a time, at most 15 minutes): our virtual phone. Only `tool/phone.sh` knows its name and its port, so never write them anywhere else. `source tool/phone.sh` gives `phone <what adb should do>`, which never hangs, and `PHONE_SERIAL`; `bash tool/phone.sh start` and `stop` start and end it. The slot is free again only when the phone has really gone.
    For a turn with the real app put `CALM=1` in front: no new build and no new app test starts meanwhile, at most for 20 minutes. When the screen stands still, write down what the phone says before the turn ends: `bash tool/phone.sh tell <folder>`.
  - Builds and tests run below the normal priority, so that the phone gets the processor. `heavy.sh` does that by itself.
- Java for Gradle: `source tool/env.sh` sets `JAVA_HOME` (the system value is broken), `ANDROID_HOME` and `PATH`.
- `Unable to establish loopback connection` from Gradle means `tool/env.sh` was not sourced in that shell. A daemon started before that must be stopped once with `./gradlew --stop`.
- Every `gradle.properties` in this repo uses `org.gradle.jvmargs=-Xmx2560m -XX:MaxMetaspaceSize=768m`, `kotlin.compiler.execution.strategy=in-process` and `org.gradle.daemon.idletimeout=120000`: the PC is short of memory and several builds wait for each other.
- Flutter is 3.41.9 at `/c/src/flutter`. Do not upgrade it. Let `flutter pub add` pick versions that fit.
- Stop only processes you started, by their id.

## Public repository

The repository is public while the app is being built.

- Never commit a secret, key, token, keystore, `.env`, e-mail address or phone number of a real person, or anything about the owner. Secrets live outside the repository.
- Sample people are fictional: Ayşe, Mehmet, Zeynep, Can, Nermin, Kemal, Elif. Sample phones are `+90 555 000 00 0X`, sample e-mails end in `@example.com`.
- No outside service except Railway, GitHub and Resend. In particular **no Firebase, not even for push**: alerts reach phones over our own permanent connection (`docs/ARCHITECTURE.md`). Libraries from npm, pub.dev, Maven and Google's Android SDK are fine; prefer few, well-kept ones.

## Commits

- Small, buildable commits with an imperative subject. End every message with:
  `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`
- Git identity is already configured in the repository. Do not change it.

## Server (TypeScript)

- Node 24 LTS in production, ESM, strict TypeScript, no `any` without a comment that says why.
- One folder per feature in `server/src/modules/<feature>/`. Every request body, query and response is described with zod. Time comes from `ctx.clock`, never `Date.now()`, so tests can move the clock.
- Every family route checks membership through the shared helpers. A user must never learn that a family they are not in exists: answer 404.
- Tests use vitest against a real PostgreSQL. Cover the happy path, permissions and the timing rules of each feature.
- `docs/api/contract.json` says what every call takes and answers, written from the zod schemas. After a change of a schema run `npm run contract` in `server/` and commit the file; a test fails while it is old. The tests of the app are held to it, so a change that the app does not know yet turns them red.

## App (Dart, Kotlin)

- Feature-first: `app/lib/features/<feature>/`. Shared code only in `app/lib/core` and `app/lib/domain`.
- Riverpod for state, go_router for navigation, the shared `ApiClient` for HTTP. No feature talks to another feature's internals: go through providers in `domain` or a route.
- Every screen handles loading, empty, error and offline states with the shared widgets.
- Native work lives in the plugins under `packages/`, never in `app/android/app/src/main`, so iOS can follow the same shape.
- `dart format` and the analyzer are clean before a commit.

## Language

The product speaks **seven languages, each as if it were written by a native speaker**: Turkish (`tr`), English (`en`), French (`fr`), German (`de`), Spanish (`es`), Portuguese (`pt`, Brazilian) and Arabic (`ar`, right to left). This covers the app, notifications, e-mails, widget, watch, website and store texts.

- Feature work writes `tr` and `en`, both by hand, Turkish first. The other five are written later by one native-level writer per language from those two, using `docs/GLOSSARY.md`. A missing translation falls back to English and is reported by the tool; a release needs none missing.
- App strings live in `app/l10n/<feature>_<lang>.arb`, each key prefixed with the feature name (`medsTitle`). `dart run tool/l10n.dart` in `app/` merges them and generates the Dart code, which is not committed. No string is hard-coded in a widget.
- Server strings live in `server/src/i18n/<lang>/<feature>.json`. Android strings live in each module's `res/values/strings.xml` (English) and `values-tr`, `values-fr`, `values-de`, `values-es`, `values-pt`, `values-ar`.
- All of them use ICU plurals and named placeholders. Never glue sentences together from pieces: Arabic has six plural forms and German and Turkish change word order. Give each key a description when the meaning is not obvious.
- Never put a name next to a Turkish suffix ("Ayşe'nin"). Write "Ayşe: konum kapalı" or "Ayşe konumunu kapattı", so every name works.
- The person's own language decides the text they receive, not the sender's.

**Right to left.** Everything mirrors in Arabic. In Flutter use only `EdgeInsetsDirectional`, `AlignmentDirectional`, `PositionedDirectional`, `BorderRadiusDirectional`, `TextAlign.start/end`; in Android `start/end` attributes. Arrows and "back" icons mirror; clocks, media controls, maps, phone numbers and codes do not. `left`/`right` in a feature fails the check.

**Voice.** Short, plain, active sentences. A button says what happens: "Siren çal", not "Tamam". An error says what happened and what to do. No exclamation marks in alerts, no jokes in emergencies.

## Definition of done

1. The behaviour in `docs/FEATURES.md` for your feature works, including the failure cases.
2. Tests exist and pass; analyzer, formatter and type checker are clean.
3. Every new screen was rendered to an image with the screenshot harness and looked at: Turkish, English, German (long words) and Arabic (right to left; use the English text mirrored until Arabic exists), light and dark, 360x800, and text scale 1.3. The owner asked for very high visual quality that is elegant, simple and clear, so judge each picture against `docs/DESIGN.md` and refine it at least twice before reporting.
4. The report says what works and how it was checked, what was not checked, what is missing, and any change needed in someone else's area. Do not claim something works unless you saw it work.
