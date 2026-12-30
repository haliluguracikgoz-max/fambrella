# Design

The owner asked for one thing: **very high visual quality, elegant, and at the same time simple and clear.** When in doubt, remove something.

## The idea

Fambrella = family + umbrella. **Every family member is one panel of the umbrella. One panel is lit: the person you are looking at.**

An ink-blue umbrella with a single yellow panel is the brand mark, the top of the home screen and the way selection works everywhere. That is the only decoration the product has.

- Tagline: "Bütün aile tek şemsiyenin altında." / "The whole family under one umbrella."
- Character: calm, precise, warm. Closer to a well-made watch than to a toy.

## What makes it elegant

1. **Quiet surfaces.** White and a barely cool grey, ink text, hairlines. No gradients, no glows, no tinted card piles, no decorative icons. One exception: on maps without the canopy the map fades into `ground` under the clock.
2. **One accent.** Yellow appears once per screen: on the lit panel, the current item or the brand mark. Never as a background for whole areas and never on two things at once. The one exception is the panel of a full-screen alert that asks for somebody (question, siren, timer): there it fills the panel and is the only yellow.
3. **Space does the grouping.** Prefer whitespace and a hairline over a box. A card is used only when something is an object you can act on as a whole. No card inside a card.
4. **Type does the hierarchy.** One family, big size steps, few weights. No all-caps labels, no letter-spaced eyebrows.
5. **Exact alignment.** Everything sits on the 4 px grid and shares the 20 px screen margin. Numbers line up.
6. **One primary action per screen.** Everything else is a quiet text or outline button.

## Colour tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `ink` | `#141E33` | `#F2F4F9` | text, icons |
| `inkSoft` | `#5B6680` | `#A3ADC4` | secondary text |
| `ground` | `#F6F7FA` | `#0B1220` | screen background |
| `card` | `#FFFFFF` | `#141D30` | sheets, cards, fields |
| `line` | `#E3E7EF` | `#243049` | hairlines, outlines |
| `action` / `onAction` | `#141E33` / `#FFFFFF` | `#F2F4F9` / `#141E33` | primary button |
| `sun` / `onSun` | `#FFC42E` / `#141E33` | same | the one accent |
| `sunSoft` | `#FFF4D6` | `#332A12` | rare tinted surface next to the accent |
| `canopy` / `onCanopy` | `#141E33` / `#FFFFFF` | `#1B2740` / `#F2F4F9` | the umbrella band |
| `rain` | `#2D5BD8` | `#8FB0FF` | links, focus, switches |
| `rainSoft` | `#EAF0FE` | `#1A284A` | information banner |
| `sos` / `onSos` | `#D4213A` / `#FFFFFF` | `#FF5D70` / `#141E33` | emergencies only |
| `sosSoft` / `sosText` | `#FDE8EB` / `#B81A31` | `#3B141C` / `#FF8A97` | emergency banner, destructive text |
| `safe` / `safeSoft` | `#0F7B55` / `#E0F4EC` | `#4FCB9A` / `#10342A` | I'm OK, arrived, taken |
| `warn` / `warnSoft` | `#9A5300` / `#FFEFD9` | `#FFB964` / `#38270F` | low battery, late, missed |

A red fill means emergency and nothing else. Deleting is a quiet button with `sosText`.

**Member tints**, by `colorIndex`, one even family of soft colours at the same lightness. Used for the avatar without a photo, the marker ring and calendar dots. Text on them is always `#141E33`, in both themes:

0 sun `#E1C487`, 1 apricot `#F4B894`, 2 rose `#FAB1B2`, 3 orchid `#EBB3DD`, 4 lavender `#CBBDF9`, 5 periwinkle `#ACC7FF`, 6 sky `#89D4F1`, 7 sage `#96D9B4`

## Type

One family: **Figtree**, bundled (400, 500, 600, 700). It covers Turkish, English, French, German, Spanish and Portuguese; `₺` falls back to the system font. Arabic uses **IBM Plex Sans Arabic** in the same weights, with line height raised by 4 and no negative tracking.

| Role | Weight | Size / line | Tracking |
|---|---|---|---|
| display | 600 | 34 / 40 | -0.8 |
| title | 600 | 26 / 32 | -0.5 |
| heading | 600 | 19 / 26 | -0.2 |
| body | 400 | 16 / 24 | 0 |
| label | 600 | 15 / 20 | 0 |
| caption | 500 | 13 / 18 | 0 |

Times, counters, distances and battery use tabular figures (`tnum`). Nothing is smaller than 13. Sentence case everywhere.

## Shape and depth

- Radii: 12 fields and chips, 16 buttons, 20 cards, 28 sheet tops, full circle for avatars.
- The **arch**, the lower edge of an umbrella panel (concave, tips down, exactly as in the mark), belongs to the canopy, the splash, the welcome screen and the full-screen alerts, which are one panel as wide as the phone. Nowhere else.
- Depth comes from tone and hairlines. One soft shadow exists (`0 6 24, ink at 10 %`) and only for what floats above the map.
- Screen margin 20. Between related items 12, between groups 32.

## Signature: the canopy

On the home screen the umbrella hangs over the map: an ink band split by hairline seams into one panel per member, each ending in an arch with its tips down. Each member's avatar sits in their panel with the first name under it.

- Tapping a panel lights it: it turns `sun`, lowers by 8 px, and the map moves to that person. Only one panel is lit.
- State is part of the panel: no signal dims the avatar and adds a small slash; low battery or late adds a small `warn` dot with an icon; an emergency turns the whole panel `sos` with a slow pulse. An icon and words always go with the colour.
- The last panel is an outlined "+" that invites someone. More members than fit scroll sideways.

## Screens

`docs/SCREENS.md` shows how each one looks and why, with the eight rules all of them share ("The hand"). Where the two documents differ, `SCREENS.md` is newer.

- **Tabs**: Aile (map and canopy), Mesajlar, **SOS** (centre), Bugün, Menü. The tab bar is `card` with a hairline; the SOS button is the only filled shape in it. While the SOS tab is open it is an outline, because the button has moved up into the screen and there are never two.
- **Aile**: full-bleed map, canopy on top, a sheet at the bottom. A row: avatar, name, "Evde, 2 saattir", battery. Tapping opens the person: one line of status, then a row of five round quiet actions (Nasılsın?, Mesaj, Ara, Yol tarifi, Siren), then today's movements.
- **SOS**: hold 2 seconds while a ring closes and the phone vibrates. A short tap opens the emergency sheet: SOS, sessiz SOS, 112'yi ara, siren çal.
- **Bugün**: the date as the title, then one time-ordered list (doses, appointments, tasks). The mood row is a single line of five faces below it.
- **Menü**: plain grouped rows. No icon grid.
- **Büyük butonlu mod**: one screen, no tabs, no map. Four to six full-width tiles at least 96 px high, icon and words at 26 sp: İyiyim, Ara, Mesaj, İlacım, Yardım iste (hold). A question that needs an answer takes the whole top half.

## Components

Built once in `app/lib/core/ui` and used everywhere: scaffold with large title, canopy, buttons (primary ink, outline, quiet, emergency), hold-button, list row, card, avatar, chip, switch row, text field, sheet, banner, empty state, error state, skeleton, time and duration text.

## Motion

One moment per screen at most. At launch the umbrella opens once (600 ms). The lit panel lowers with a soft spring. Emergencies pulse at 1 Hz or slower. Everything else is a 200 ms ease-out fade or slide. With reduced motion, fades only.

## Icons and pictures

- Icons: Phosphor, regular weight, 24 px, `ink`. Fill weight only for the current tab and emergencies. No icon without a reason, no emoji in the interface.
- Pictures: one system. The same small umbrella sheltering **one** object: a speech bubble, a pill, a calendar, a house, a map pin. Flat shapes, ink and white with one `sun` panel, lots of empty space, no outlines, no cartoon people. They work on both themes and use only what `flutter_svg` supports.
- Mood uses five drawn faces in the same style, not emoji.
- Map: near-monochrome land and roads, pale water, small ink-soft labels, so that people stand out. A marker is the avatar with a white ring and a small tail; the lit person's ring is `sun`. Approximate location is a soft circle without a pin.

## Accessibility

- Touch targets at least 48 px, 72 px in the big-button mode. Text contrast at least 4.5:1.
- Layouts survive text scale 2.0: rows grow, nothing is cut or overlaps.
- Every icon button has a spoken label. Emergencies also vibrate and light the screen edge.
- Arabic mirrors the whole layout, including the canopy order and the sheet rows. German words are long: buttons wrap to two lines before they shrink.
- Elegance never costs clarity: if a label is needed to understand something, the label stays.
