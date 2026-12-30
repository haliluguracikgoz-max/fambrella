# Design

## The idea

Fambrella = family + umbrella. **Every family member is one panel of the umbrella.** The brand mark, the home screen and the member colours all come from that one idea. When someone needs help, their panel changes first.

- Tagline: "Bütün aile tek şemsiyenin altında." / "The whole family under one umbrella."
- Character: warm, calm, dependable. Rainy-day yellow on deep ink blue. Never cute during an emergency.

## Colour tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `ink` | `#17233F` | `#F1F4FB` | text, icons |
| `inkSoft` | `#5A6785` | `#A9B4CC` | secondary text |
| `ground` | `#F3F6FC` | `#0E1628` | screen background |
| `card` | `#FFFFFF` | `#182338` | cards, sheets |
| `line` | `#DDE4F0` | `#2A3852` | outlines, dividers |
| `canopy` | `#FFC233` | `#FFC233` | brand fill, primary button, always with ink `#17233F` on top |
| `canopySoft` | `#FFF1CC` | `#3A3114` | tinted surfaces |
| `rain` | `#2C5FE0` | `#8FB1FF` | links, selection, focus, toggles |
| `rainSoft` | `#E4ECFF` | `#1D2D54` | selected rows, info banners |
| `sos` | `#D92638` | `#FF5C6C` | emergencies only |
| `sosSoft` | `#FFE3E6` | `#44161D` | emergency banners |
| `safe` | `#12855A` | `#4CCB97` | "İyiyim", arrived, taken |
| `safeSoft` | `#DDF5EA` | `#12382A` | positive banners |
| `warn` | `#A85B00` | `#FFB65C` | low battery, late, missed |
| `warnSoft` | `#FFECD1` | `#3D2A10` | warning banners |

Red means emergency and nothing else: deleting something uses an ink outline button with red text, never a red fill.

Member panels, by `colorIndex`. Text and icons on them are always ink `#17233F`, in both themes:

0 yellow `#FFC233`, 1 coral `#FF7A66`, 2 teal `#2FB5A8`, 3 violet `#A48BFA`, 4 sky `#5CA5FF`, 5 green `#6CC27C`, 6 pink `#F47FB4`, 7 orange `#FF9A3D`

## Type

- **Fredoka** (600, 500) for the wordmark, screen titles, big numbers and simple-mode buttons.
- **Atkinson Hyperlegible Next** (400, 600, 700) for everything else. It was drawn for low-vision readers, which is why a family app with grandparents in it uses it.
- Both are bundled, never fetched at run time. Both must show ğ Ğ ş Ş ı İ ç Ç ö Ö ü Ü correctly.

| Role | Font | Size / line |
|---|---|---|
| display | Fredoka 600 | 30 / 36 |
| title | Fredoka 600 | 22 / 28 |
| heading | Atkinson 700 | 18 / 24 |
| body | Atkinson 400 | 16 / 24 |
| label | Atkinson 600 | 15 / 20 |
| caption | Atkinson 400 | 13 / 18 |

Times, counters and battery use tabular figures. Nothing is smaller than 13.

## Shape and depth

- Radii: 12 chips and fields, 16 buttons, 20 cards, 28 sheet tops.
- The **scallop**, the curved lower edge of an umbrella, is the one decorative shape. Use it for the home canopy, the splash, onboarding and big empty states. Do not sprinkle it elsewhere.
- Separate with tone and a 1 px `line` outline. Shadows only for things floating above the map.
- 16 px screen margin, 8 px spacing grid. Left-align text.

## Signature: the canopy

At the top of the home screen the umbrella hangs over the map: a band split into one panel per member, each in the member's colour, with a scalloped lower edge and the member's avatar sitting in the scallop.

- Tapping a panel lowers it a little and moves the map to that person.
- State shows on the panel itself: normal; faded with a slash when there is no signal; `warn` ring for low battery or late; `sos` fill with a slow pulse for an emergency. Colour is never the only signal: an icon and text always go with it.
- An outlined "+" panel invites someone while there are fewer than eight members. More members scroll sideways.

## Screens

- **Tabs**: Aile (map and canopy), Mesajlar, **SOS** (raised centre button), Bugün, Menü.
- **Aile**: full-bleed map, canopy on top, a sheet at the bottom with the family list. A row shows avatar, name, where they are and since when, battery, and one main action. Selecting a person opens their sheet: Nasılsın?, Mesaj, Ara, Siren, Yol tarifi, geçmiş.
- **SOS**: hold for 2 seconds; a ring fills while holding and the phone vibrates. A short tap opens the emergency sheet: SOS, sessiz SOS, 112'yi ara, siren çal.
- **Bugün**: one time-ordered list of today's doses, appointments and tasks, with the mood row on top and the lists below.
- **Menü**: grouped rows: Aile, Güvenlik, Sağlık, Ayarlar.
- **Büyük butonlu mod** (simple mode): one screen, no tabs, no map. At most six tiles, each at least 96 px high, icon and words at 24 sp or larger: İyiyim, Ara, Mesaj, İlacım, Yardım iste (hold). Whatever needs an answer now takes the top of the screen.

## Components

Built once in `app/lib/core/ui` and used everywhere: scaffold, canopy, buttons (primary yellow, secondary outline, quiet, emergency), hold-button, card, list row, avatar, chip, switch row, text field, sheet, banner, empty state, error state, skeleton, time and duration text.

## Motion

One moment per screen at most. The umbrella opens once at launch (600 ms). A selected panel drops with a soft spring. Emergencies pulse at 1 Hz, never faster, for photosensitive users. Everything else is a 200 ms fade or slide. With reduced motion on, use fades only.

## Icons and pictures

- Icons: Phosphor, regular weight; fill weight for selected and emergency.
- Illustrations: flat shapes in the brand colours, no outlines, no gradients, rounded people of different ages under or around an umbrella. They must work on both themes and use only what `flutter_svg` supports.
- Map: quiet, low-saturation land and roads in our own style, so that people and places stand out. A marker is the member's avatar on their colour with a small scalloped tail. Approximate location is a soft circle without a pin.

## Accessibility

- Touch targets 48 px or more, 72 px or more in simple mode. Contrast at least 4.5:1 for text.
- Layouts survive text scale 2.0: rows grow, nothing is cut.
- Every icon button has a label for screen readers. Emergencies also vibrate and flash the screen edge.
