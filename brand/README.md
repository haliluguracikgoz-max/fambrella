# Fambrella brand

![All pieces at a glance](sheet.png)

An umbrella made of panels that are the family. One panel is lit: the person you are looking at. That is the whole idea, and the only decoration the product has.

## What is where

| Folder | What it holds |
|---|---|
| `logo/` | mark, small mark, wordmark, two lockups. `-dark` is for dark surfaces, `-mono` for one colour |
| `export/android-res/` | launcher icon, status bar icon, two tiles, splash icon, colours. Copy it over `app/src/main/res/` |
| `export/ios/`, `play/`, `wear/` | the app icon as PNG |
| `export/web/` | favicons, home-screen icons, link previews `og-<lang>.png` |
| `export/store/` | Play feature graphic in seven languages |
| `illustrations/` | 20 pictures, each with a `-dark` twin |
| `mood/` | five faces, each also `-dark` and `-lit` (the chosen one) |
| `sounds/` | five sounds and the script that makes them |
| `fonts/` | Figtree and IBM Plex Sans Arabic with their licences |
| `tokens.json` | the exact colours, type sizes and radii of `docs/DESIGN.md` |
| `explorations/` | how the mark was found, and its construction |

## The mark

- `mark.svg` on light, `mark-dark.svg` on dark. Use `-mono` only where a second colour is impossible.
- At 24 px and below use `mark-small.svg`. Its gaps are exactly one pixel wide at 16 px.
- Leave a quarter of its width free on every side.
- Never tilt, stretch, recolour, outline or shade it. Never mirror it, not in Arabic either: the lit panel is the right one.
- The name is drawn, not typed: `wordmark.svg` or a lockup, at least 96 px wide. In running text write "Fambrella".

## Yellow

The mark, a picture and a chosen mood face each bring the one yellow thing a screen may have. Do not put a second one beside it.

## Pictures and faces

- Pictures work from 96 px and look best at 160 to 240 px. Centre them. They are drawn to look right in Arabic without being mirrored.
- They repeat what the text says, so hide them from screen readers. Red belongs to `sos` alone.
- Faces run from 1, very low, to 5, very good. They stay clear down to 20 px and need a spoken label. `-lit` is the same file for light and dark.

```dart
SvgPicture.asset('assets/illustrations/chat${isDark ? '-dark' : ''}.svg', width: 200, excludeFromSemantics: true)
```

## Android

```xml
<!-- manifest -->
android:icon="@mipmap/ic_launcher"  android:roundIcon="@mipmap/ic_launcher_round"
<!-- launch theme, Android 12 and later -->
<item name="android:windowSplashScreenBackground">@color/fambrella_ground</item>
<item name="android:windowSplashScreenAnimatedIcon">@drawable/ic_splash</item>
```

Notifications use `ic_stat_fambrella`, tinted with `fambrella_ink`. The quick settings tiles use `ic_tile_sos` and `ic_tile_ok`.

## Web

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

`icon-192.png` and `icon-512.png` fill their square and keep the mark inside the safe circle, so the web manifest can list them as `"any maskable"`.

## Sounds

| File | Length | For |
|---|---|---|
| `siren.wav` | 3 s, loops | the siren on someone's phone |
| `sos.wav` | 3.06 s, loops | an SOS reaching the family |
| `urgent.wav` | 1.5 s | something that needs an answer soon |
| `soft.wav` | 0.7 s | everyday notices |
| `arrive.wav` | 1.1 s | someone arrived or is well |

- The two loops join without a click if the player adds no gap of its own. `AudioTrack` with loop points does not, `MediaPlayer` may.
- Their levels are set against each other, so do not normalise them.
- Never flash the screen in the rhythm of `sos.wav`. More than three flashes a second can cause seizures.

## Type and colour

- Take the fonts from `fonts/`. Figtree files cut from the variable font all call themselves "Figtree Light", and iOS then loads only one of them. These carry their own names.
- `tokens.json` follows `docs/DESIGN.md`. Its `picture` block adds four tones that exist only inside the pictures and faces.

## Building

Change the sources in `src/` or `tokens.json`, never a finished file. The taglines are in `src/texts.json`.

```sh
node brand/build.mjs                  # everything
node brand/build.mjs android web      # only these steps
node brand/build.mjs check            # fails if a committed file is out of date
python brand/sounds/make_sounds.py    # the sounds
```

The build needs Node 22.2 or later and two packages. Install them outside the checkout and point to them:

```sh
npm install --prefix <folder> --ignore-scripts @resvg/resvg-js@2.6.2 harfbuzzjs@1.6.4
FB_BRAND_DEPS=<folder> node brand/build.mjs
```

`C:/src/fb-build/brand` is found without the variable. The build stops if a drawing uses something `flutter_svg` cannot draw, a colour that is not a token, or a letter the font does not have.

A new picture is a file in `src/illustrations/`: copy a short one, keep the `_shelter.svg` line and draw one object below the canopy.
