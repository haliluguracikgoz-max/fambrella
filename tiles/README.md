# Fambrella's map

One small server that holds the whole map of the app: vector tiles, a light and a dark style in seven languages, label fonts and icons. The data comes from OpenStreetMap through [Protomaps](https://protomaps.com). Phones talk to this server only, never to a map provider. It runs at https://tiles.fambrella.online.

| | |
|---|---|
| European Union, Switzerland, Türkiye, all of Cyprus | every street and building, zoom 0 to 15, with a margin of about 30 km around them |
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

Then open http://localhost:8080. Copying needs [`pmtiles`](https://github.com/protomaps/go-pmtiles/releases) in the path, or its place in `PMTILES_BIN`. Without the two settings in the last line 5.4 GB are copied: the world, and Türkiye with Cyprus in detail. Without a bucket the detail is one more file in `DATA_DIR`.

`node scripts/smoke.ts https://…` looks at a running service from the outside, the way the app does. `node scripts/speed.ts https://…` measures how fast it is in three cities.

## Deploy

```sh
railway up --service tiles --path-as-root .
```

The image is only built when types and tests pass. The service on Railway needs:

- a volume at `/data` with room for the world twice, the old and the new one (20 GB),
- a bucket of its own in the same region for the detail. The variables `S3_…` refer to it, such as `S3_BUCKET=${{map.BUCKET}}`, so nobody has to copy a key,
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
| `DETAIL_COUNTRIES` | `TR,CY` | what gets full detail: countries as two letters, `EU` for its 27 countries, `WORLD` for everything. Empty: only the coarse world |
| `DETAIL_BOXES` | | further areas: `west,south,east,north;…` in degrees |
| `DETAIL_MARGIN` | `1` | how many map cells of about 30 km to add all around |
| `DETAIL_MAXZOOM`, `WORLD_MAXZOOM` | `15`, `10` | how deep each part goes |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION` | none, `auto` | the bucket for the detail |
| `MAX_GIGABYTES` | `10` | copies nothing if the volume would have to take more. The bucket has no limit |
| `PORT`, `DATA_DIR` | `8080`, `/data` | |
| `PMTILES_BIN`, `PLANET_URL`, `BUILDS_URL` | | the copy tool, and where the data comes from |

**Another host name:** add the domain to the service and set `PUBLIC_URL` to it. The old address goes on working.

**Only for one website:** `ALLOWED_ORIGIN` shuts out the pages of all others, also those on your own computer: `design/`
takes its pictures of the map from there. The preview page then works under `PUBLIC_URL` only. The app sends no origin
and is not affected. It is one website and not a list, because Railway's CDN has one copy of an answer for everybody.

## Cover more

Change one variable, `DETAIL_COUNTRIES`; it runs with `EU,CH,TR` today. The service does the rest: it copies the blocks that are missing, goes on with the old map until all of them are there and checked, and then removes what it no longer needs. Blocks that stay the same are not copied again, as long as Protomaps still has their day (see below). After that the change brings the newest day, and everything is copied. `/health` shows how far it is.

| `DETAIL_COUNTRIES` | In the bucket | Per month | One copy | Time |
|---|---|---|---|---|
| `TR,CY` | 1.5 GB | $0.02 | $0.08 | 90 seconds |
| **`EU,CH,TR`** | **35.7 GB** | **$0.54** | **$1.80** | **18 minutes** |
| `EU,CH,TR,GB,NO,IS,LI` | about 42 GB | $0.63 | $2.10 | |
| `WORLD` | about 137 GB | $2.10 | $7 | some hours |

The coarse world is on the volume: 0.6 / 1.6 / **3.9** / 8.2 / 18 GB down to zoom 8 / 9 / **10** / 11 / 12.

## Update the data

Two or three times a year is enough. Protomaps offers a new day every day, but takes most of them away again after about six.

1. Pick the newest day from the [list](https://maps.protomaps.com/builds/), set `DATA_BUILD` to it, and deploy the change.
2. The old map stays up while the new one is copied, about 18 minutes. `/health` shows `copying`, then the new day. Nothing is lost when the service restarts meanwhile: it goes on with the next block.
3. Run the smoke script, the speed script, and look at the preview page.
4. Redeploy once more. Copying fills the memory up to its ceiling, and only a new start gives it back.

## What happens when

| Situation | The service |
|---|---|
| starts, the files are there | opens them and is ready in less than a second, without any network. Then it looks whether all blocks are in the bucket |
| starts on an empty volume | copies the world and serves it after a minute and a half. The detail follows within seconds if the bucket has it, else after it is copied |
| gets other settings or another day | keeps the old map up until the new one is whole, then deletes the old one |
| cannot finish a copy | throws the half file away and tries again after 1, 5, 15 and 60 minutes, then every hour |
| gets no answer from the bucket | asks a second time after a quarter of a second, gives up after three, and shows the enlarged world instead. Phones may keep that for a minute only, then the detail comes back by itself. `/health` tells the `problem` |
| finds at a start that a file cannot be read, or that a block is gone or not whole | copies it again, and serves meanwhile what is left |
| needs something of a day that Protomaps no longer has | copies all of the newest day, and says so in `/health`. The old map stays up until then. What is all there already is never asked for again, so an old day can go on for years |

## How a tile is made

1. **Read** from the world on the volume or from the detail in the bucket. Both parts meet along the edges of whole tiles, so there is no seam and no name appears twice. The detail is cut along the tiles of zoom 5 into blocks, one PMTiles file each. The index of all blocks is on the volume, in `detail-….blocks`. The bucket takes 0.2 seconds for any read, small or large, so the service reads pieces of 1 MB, which hold a whole neighbourhood, and keeps the last 48 in memory.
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

Measured on 30 December 2026, at Railway's prices of that day. Everything together is **2 to 4 dollars a month**, and $1.80 for every update of the data.

| | Use | Per month |
|---|---|---|
| Bucket: the detail | 35.7 GB at $0.015. Reading is free | $0.54 |
| Volume: the world and the index | 4.2 GB at $0.15 | $0.63 |
| Memory | 0.13 to 0.2 GB, up to the ceiling of 0.5 GB while copying | $1 to $2; at the ceiling $5 |
| Processor | 2.4 ms per tile | cents |
| Traffic | first look around with 13 moves: 1.3 MB, plus 0.25 MB once for fonts and icons | $0.05 per GB, nothing for what the CDN answers |

**Full detail for the whole world** is one variable, `DETAIL_COUNTRIES=WORLD`: about $1.50 a month more and $7 for every copy. It has been prepared and tested in parts, but never copied.

The map is public and has no key. Whoever knows the address can use it, at our expense. A usage limit in Railway is the brake for that.

## Speed

`node scripts/speed.ts https://tiles.fambrella.online`, from outside of Railway on 30 December 2026: 100 tiles of zoom 12 to 15 in each city, six at once, right after a deploy.

| 95 of 100 tiles within | Berlin | İstanbul | Dublin |
|---|---|---|---|
| cold: nobody has looked there since the start | 536 ms | 571 ms | 611 ms |
| the service has the neighbourhood in memory | 165 ms | 111 ms | 139 ms |
| warm: the CDN has them | 67 ms | 40 ms | 47 ms |

Half of the tiles take 98 to 134 ms cold, 51 to 75 ms from memory and 23 to 25 ms warm. A phone keeps every tile it has seen, so it asks only once. The slow ones among the cold tiles wait for the bucket, whose reads take 0.2 seconds and now and then half a second.

## Privacy

The service itself writes down no request. Railway's proxy in front of it does, with time, IP address and path, and keeps that for 30 days on our plan. The path of a tile tells which part of the map somebody looked at, though not who it was or whom they were looking for.

## Licences

The data is under the Open Database License, everything else under BSD, MIT or the SIL Open Font License. [NOTICE](NOTICE) has the details.
