# Fambrella's map

One small server that holds the whole map of the app: vector tiles, a light and a dark style in seven languages, label fonts and icons. The data comes from OpenStreetMap through [Protomaps](https://protomaps.com). Phones talk to this server only, never to a map provider. It runs at https://tiles.fambrella.online.

| | |
|---|---|
| Türkiye and Cyprus | every street and building, zoom 0 to 15, with a margin of about 30 km around them |
| Rest of the world | zoom 0 to 10: towns, main roads, water. Closer in, the server enlarges it, so the map never ends |
| Closer than zoom 15 | the phone enlarges the last tile, up to a single house |

## Addresses

| Address | Answer |
|---|---|
| `/styles/light.json?lang=tr`, `/styles/dark.json?lang=tr` | the style, all the app needs to know. `lang` is tr, en, fr, de, es, pt or ar; anything else means en |
| `/tiles/{z}/{x}/{y}.mvt` | a tile |
| `/fonts/{fontstack}/{range}.pbf`, `/sprites/{version}/icons@2x.png` | label fonts and icons |
| `/health` | the day of the data, what it covers, what is being copied, what went wrong |
| `/` | a page to look at both themes, all languages and typical places |

**In the app**, give MapLibre the address of the style and nothing else. It shapes Arabic by itself. Its attribution button has to stay: the licence of the data asks for "© OpenStreetMap" on every map.

## Run it here

```sh
npm ci
sh scripts/assets.sh      # once: makes the fonts and icons, about half a minute
npm run check && npm test
DATA_DIR=data WORLD_MAXZOOM=6 DETAIL_COUNTRIES= npm start   # a coarse world of 45 MB
```

Then open http://localhost:8080. Copying needs [`pmtiles`](https://github.com/protomaps/go-pmtiles/releases) in the path, or its place in `PMTILES_BIN`. Without the two settings in the last line the full 5.4 GB are copied.

`node scripts/smoke.ts https://…` looks at a running service from the outside, the way the app does.

## Deploy

```sh
railway up --service tiles --path-as-root .
```

The image is only built when types and tests pass. The service on Railway needs:

- a volume at `/data` with room for the old and the new map at the same time (20 GB),
- `/health` as its health check, and one replica, because a volume belongs to one,
- the CDN switched on, emptied completely on every deploy,
- a ceiling of 0.5 GB memory and 1 vCPU. That is enough for copying too, and it caps the bill.

A deploy interrupts the service for about two seconds, as always with a volume. The CDN covers most of that.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `PUBLIC_URL` | Railway's domain | address that the styles point to |
| `ALLOWED_ORIGIN` | every website | the only website whose pages may load the map, such as `https://www.example.com` |
| `DATA_BUILD` | what is there, else the newest | day of the data, such as `20261229` |
| `DETAIL_COUNTRIES` | `TR,CY` | countries with full detail, as two letters. Empty: only the world |
| `DETAIL_BOXES` | | further areas: `west,south,east,north;…` in degrees |
| `DETAIL_MARGIN` | `1` | how many map cells of about 30 km to add all around |
| `DETAIL_MAXZOOM`, `WORLD_MAXZOOM` | `15`, `10` | how deep each part goes |
| `MAX_GIGABYTES` | `10` | copies nothing if the area would need more |
| `PORT`, `DATA_DIR` | `8080`, `/data` | |
| `PMTILES_BIN`, `PLANET_URL`, `BUILDS_URL` | | the copy tool, and where the data comes from |

**Another host name:** add the domain to the service and set `PUBLIC_URL` to it. The old address goes on working.

**Only for one website:** `ALLOWED_ORIGIN` shuts out the pages of all others, also those on your own computer: `design/`
takes its pictures of the map from there. The preview page then works under `PUBLIC_URL` only. The app sends no origin
and is not affected. It is one website and not a list, because Railway's CDN has one copy of an answer for everybody.

## Cover more

Change the settings; the service does the rest. It first measures what the new area needs and refuses it if that is more than `MAX_GIGABYTES`. `/health` then says how much it would have been. To know beforehand:

| Part | Size |
|---|---|
| World down to zoom 8 / 9 / **10** / 11 / 12 | 0.6 / 1.6 / **3.9** / 8.2 / 18 GB |
| Türkiye and Cyprus, zoom 11 to **15** (to 14) | **1.5 GB** (0.8 GB) |
| Germany in addition | 6.7 GB |
| Everything, everywhere | 141 GB |

## Update the data

Two or three times a year is enough. Protomaps offers a new day every day, but takes most of them away again after about six.

1. Pick the newest day from the [list](https://maps.protomaps.com/builds/), set `DATA_BUILD` to it, and deploy the change.
2. The old map stays up while the new one is copied, about two minutes. `/health` shows `copying`, then the new day.
3. Run the smoke script and look at the preview page.
4. Redeploy once more. Copying fills the memory up to its ceiling, and only a new start gives it back.

## What happens when

| Situation | The service |
|---|---|
| starts, the files are there | opens them and is ready in less than a second, without any network |
| starts on an empty volume | copies the world, serves it after a minute and a half, and adds the detail 40 seconds later |
| gets other settings or another day | keeps the old map up until the new one is whole, then deletes the old one |
| cannot finish a copy | throws the half file away and tries again after 1, 5, 15 and 60 minutes, then every hour |
| is asked for too large an area | copies nothing, keeps its map, and says so in `/health` |
| finds a file it cannot read | removes it, copies it again, and serves meanwhile what is left |
| is asked for a day that is gone | keeps its map. On an empty volume it takes the newest day |

## How a tile is made

1. **Read** from one of two files on the volume, `world-…pmtiles` or `detail-…pmtiles`. Both parts meet along the edges of whole tiles, so there is no seam and no name appears twice.
2. **Enlarge** (`src/enlarge.ts`) the tile of zoom 10 where there is no detail. MapLibre on phones takes a missing tile for an empty one, so this cannot be left to the app.
3. **Mark** the line across Cyprus (`src/cyprus.ts`), which the data does not call a border. Like every border that is not generally agreed on, it is drawn dashed.
4. **Thin out** (`src/recipe.ts`) what the styles never draw. This halves most tiles.

Every address in a style carries a version made from the data and from the code that makes tiles. It changes when either does, so phones and the CDN may keep a tile for good.

## Change the look

- `src/style/palette.ts`: the colours of both themes, derived from `docs/DESIGN.md`.
- `src/style/layers.ts`: what is drawn, from which zoom on, and how wide. `names.ts`: which name a label shows.
- `src/recipe.ts`: what tiles carry. The tests fail when a style asks for more than that, when a text gets too faint, and when a style uses something the MapLibre versions of the app do not know.
- `assets/icons/*.svg` and `scripts/`: icons, fonts, and the outlines of the countries.

## Costs

Measured on 30 December 2026, at Railway's prices of that day. Everything together is **1 to 3 dollars a month**.

| | Use | Per month |
|---|---|---|
| Storage | 5.7 GB | $0.86 |
| Memory | 0.04 GB after a start, 0.2 GB after 11,000 different tiles | $0.40 to $2; at the ceiling $5 |
| Processor | 2.4 ms per tile | cents |
| Traffic | first look around with 13 moves: 1.3 MB, plus 0.25 MB once for fonts and icons | $0.05 per GB, nothing for what the CDN answers |

Half of the tiles arrive within 35 ms from the server and within 25 ms from the CDN.

**Full detail for the whole world** would be 141 GB. On a volume that is $21 a month, and twice the room while updating. In a Railway bucket it is about $2, plus about $7 for each update, but the service would first have to learn to read from a bucket.

The map is public and has no key. Whoever knows the address can use it, at our expense. A usage limit in Railway is the brake for that.

## Privacy

The service itself writes down no request. Railway's proxy in front of it does, with time, IP address and path, and keeps that for 30 days on our plan. The path of a tile tells which part of the map somebody looked at, though not who it was or whom they were looking for.

## Licences

The data is under the Open Database License, everything else under BSD, MIT or the SIL Open Font License. [NOTICE](NOTICE) has the details.
