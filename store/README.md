# Google Play

Everything the store and the Play Console need, ready to paste. What Google demands and why we do it like this: [`docs/PLAY.md`](../docs/PLAY.md).

| | |
|---|---|
| [`YAYIN-LISTESI.md`](YAYIN-LISTESI.md) | What only the owner can do, in Turkish |
| [`console/`](console/README.md) | The way through the console, step by step, and every answer |
| `listing/<language>/` | The texts of the store page in seven languages |
| [`screenshots/plan.md`](screenshots/plan.md) | The eight pictures: what they show, in which order, with which words |
| `tool/` | Checks the texts and puts texts and pictures together |

```sh
node store/tool/listing.mjs check               # lengths, forbidden words, the sentence about location
node store/tool/listing.mjs build               # writes the store page to store/out/, which Git ignores
node store/tool/console.mjs check [--strict]    # lengths, and whether the app still says the words we quote
node store/tool/pictures.mjs <folder>           # joins headline and photograph
```

**The first version** has no health features and sells the plan: `FB_HEALTH=false`, everything else as it is. All texts are written for it. Texts for other versions: `listing.mjs build --with=health,watch --plus=off --sms=off`.

The two checks run on GitHub with every push. Add `--strict` to the second one in `.github/workflows/check.yml` once the English texts of the app are complete: from then on a button with a new name stops the build until the answers for Google say the same.

Never in this folder: names and addresses of the owner or of testers, the codes for the reviewers, keys.
