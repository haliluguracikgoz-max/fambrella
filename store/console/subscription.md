# What is sold

One price, two products. Every account has seven days with everything; after that it needs a year of its own, whatever the person's role ([`docs/FEATURES.md`](../../docs/FEATURES.md), "The subscription"). Why it is done like this and which rules of Google apply: [`docs/PLAY.md`](../../docs/PLAY.md) 6.23. Only for a build with `FB_BILLING=true`.

| | `fambrella_yearly` | `fambrella_year` |
|---|---|---|
| What | subscription, renews every year | one year, bought once |
| For whom | everybody from 18 | the role *child* (13 to 17), and whoever pays for a second person with the same Google account |
| Why | the rule | Google lets a teenager ask a parent for a purchase, but not for one that renews, and one Google account can hold the subscription only once |

**There may never be another product that is bought once.** Our server counts each of them as one year.

Both pages of the console work only after a bundle with Google's billing library lies in a track. The internal test is enough. *Save* and *Activate* are two steps each time: until then nobody sees a price.

## 1. The subscription

*Monetize with Play > Products > Subscriptions* ([Google's page](https://support.google.com/googleplay/android-developer/answer/140504))

| Field | Value | |
|---|---|---|
| Product ID | `fambrella_yearly` | can never be changed or used again |
| Name | `yearly.name` in `store/listing/<language>/products.json` | people see it in the purchase window and in Google's mails. The same words as in the app, which `listing.mjs check` watches |
| Benefits | `yearly.benefits`, four lines | at most 40 characters; no price and nothing about free days, Google forbids both here |
| Description | `One year of Fambrella for one account` | only we see it |
| Tax and compliance | category *Digital App Sales* as set; for the right of withdrawal in Europe *Service* | *Service* is what Google advises when in doubt: a buyer in Europe can then have the money back within two weeks |
| Base plan | `yearly`, auto-renewing, every year | the ID is final once it is active |
| Grace period | 7 days | the app stays on while Google tries the card again |
| Account hold | leave as it is | |
| Resubscribe | **off** | on by default. A purchase would begin outside the app, and we would hear of it late |
| New countries/regions | **off** | on by default |
| Offers, free trial | **none** | the seven days come from us, before any purchase. A free phase here would make it fourteen |

## 2. The single year

*Monetize with Play > Products > One-time products* ([Google's page](https://support.google.com/googleplay/android-developer/answer/1153481)). A year that is sold once needs nothing special: Google knows no field for how long it lasts, and our server counts the 365 days.

| Field | Value | |
|---|---|---|
| Product ID | `fambrella_year` | can never be changed or used again |
| Name | `year.title` | at most 55 characters, 25 are advised. "1 year, does not renew" |
| Description | `year.description` | at most 200 characters |
| Icon | none | |
| Tax and compliance | as above | |
| Purchase option | `buy`, kind *Buy*, not *Rent*; marked as backward compatible | *Rent* ends after 60 days at the latest |
| More than one at once | **off** | |
| New countries/regions | **off** | |

That it can be bought again next year is not a setting here. In RevenueCat the product is marked as *consumable*.

## 3. The price

**4.99 USD a year for each account**, decided by the owner, the same for both products.

- The console wants prices **without tax**. Type `4.99` as the price in US dollars and let the console work out the other countries. It adds the tax where shops have to show it, so a buyer in Europe or Türkiye sees more than the bare exchange: 17 to 27 % more in the European Union.
- Look through the list of final prices once. Both products must cost the same in every country.
- Google keeps 15 %, so about 4.24 USD are left before the owner's own taxes. RevenueCat costs nothing up to 2,500 USD of sales a month and 1 % after that.
- Active in exactly the countries where the app is offered, in none beside them and none missing: whoever can install the app and cannot buy is locked out after a week.
- We never write an amount: not in the app, not in the store text, not in a picture. App and store page show what Google returns.

## 4. RevenueCat

It stands between Google and our server ([Google Play set-up](https://www.revenuecat.com/docs/service-credentials/creating-play-service-credentials)). Project, entitlement `full` and offering `default` exist.

| | What | Who |
|---|---|---|
| 1 | Google Cloud: accept its terms, once | **owner** |
| 2 | A project with *Google Play Android Developer API*, *Google Play Developer Reporting API* and *Cloud Pub/Sub API*. No Firebase, no paid service | we |
| 3 | A service account with the roles *Pub/Sub Editor* and *Monitoring Viewer*, and a JSON key for it | **ask**: the key opens the shop |
| 4 | Play Console, *Users and permissions > Invite new users*: the address of the service account, under *Account permissions* the four rights *View app information*, *View financial data*, *Manage orders and subscriptions*, *Manage store presence*. Never *Admin*. They hold for every app of the account; RevenueCat says that rights for one app alone can fail its test | **ask** |
| 5 | RevenueCat: new app *Play Store* with `online.fambrella.app`, upload the key there, delete the file. *Check credentials* can need up to 36 hours | we |
| 6 | Import the products. `fambrella_yearly:yearly` belongs to the entitlement `full` and to the package `$rc_annual`. `fambrella_year` is *consumable*, belongs to the package `year` and **not** to `full`, which would open it for ever | we |
| 7 | *Google developer notifications*: connect, paste the topic into *Monetize with Play > Monetization setup*. Without it we hear of refunds late | we |
| 8 | *Project settings > General*: purchases stay with the first App User ID (*Keep with original App User ID*); *Sandbox Testing Access* not for everybody; purchases that only Google's notifications tell of are not tracked | we |
| 9 | Webhook to `https://api.fambrella.online/v1/hooks/revenuecat`; *Send test event* answers 200 | we |
| 10 | The public key for Android goes into the build as `RC_KEY`, never into the repository. A key of the Test Store closes a release build on purpose | we |

No integration, no paywall and no attribute of RevenueCat is switched on: it knows the licence code and nothing else about a person.

## 5. Switches around it

| Place | Setting |
|---|---|
| *Monetize with Play > Monetization setup > Subscription settings*, Pause | off |
| *Merchandising and optimization* | confirm no suggestion |
| Promotion codes | none |
| *Manage account > Play apps settings > Monetization settings*, other ways of paying | join none |
| the same page, *License testing* | the e-mail list of all testers, **before** the first of them opens the purchase page. Whoever is missing there pays real money |
| the same page, *Payments profile* | **owner only**: name, address, bank account, tax form. The account number never passes through us |

## 6. Test

With the cards offered to the people on that list, a year lasts 30 minutes and renews six times at most. **Our server in production counts only real purchases**, except for the two review accounts: everything below is tried with `play-buy@review.fambrella.online`, on a phone whose Google account is on the list.

- [ ] Subscribe: the app is on within seconds, also on a second phone with the same e-mail.
- [ ] Cut the connection right after paying: the app comes on at the next start, and nothing is paid twice.
- [ ] A slow card: "Waiting for your payment", then on by itself. Refused: nothing is open.
- [ ] Refused at the renewal: the app stays on during the grace period, then it is off, with SOS as in the text of the page.
- [ ] Cancel: on until the end of the time that is paid for, and the page says until when.
- [ ] A second e-mail with the same Google account: the page offers the single year.
- [ ] The role *child* sees the single year and nowhere a subscription. Its year begins when the days that are left are over.
- [ ] A real family group: a teenager asks, a parent approves later, and the year starts by itself.
- [ ] Refund in the Play Console: the year is taken back.
- [ ] A phone whose account is not on the list sees real prices. *Pause* and *Resubscribe* are always on for testers, so look there whether they are off.

## 7. What the page that sells must show

In every language, also with large letters, without a tap ([Google's rule](https://support.google.com/googleplay/android-developer/answer/9900533)):

- [ ] price and period, in the currency Google returns
- [ ] that it renews every year and where to cancel, or for the single year that it does not renew
- [ ] that Fambrella cannot be used without it after the free days, and what still works: SOS, and the alarms of the family
- [ ] during the free days an X that closes it at once; afterwards, in its place, help, signing out and deleting the account
- [ ] the way to the terms and the privacy policy

And it never says "free" next to the button, because the card is charged today. It never opens beside an alarm, names no other way of paying, and never asks a teenager to talk their parents into it: "A parent or guardian can approve it or pay for it" is as far as it goes.
