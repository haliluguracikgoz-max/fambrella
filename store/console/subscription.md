# Fambrella Plus

*Monetize with Play > Products > Subscriptions.* Only for a build with `FB_PLUS=true`. The page works after the first bundle with Google's billing library lies in a track; the internal test is enough. Why one subscription and nothing else: [`docs/PLAY.md`](../../docs/PLAY.md) 6.23. Limits and steps: [Google's page](https://support.google.com/googleplay/android-developer/answer/140504).

## 1. The product

| Field | Value | |
|---|---|---|
| Product ID | `family_plus` | can never be changed or used again |
| Name | `Fambrella Plus`, the same in all languages | people see it in Google's mails |
| Benefits | `store/listing/<language>/plus-benefits.txt`, one per line | no price, no trial, at most 40 characters |
| Tax and compliance | *Service* | |
| First base plan | `monthly`, auto-renewing, every month | IDs are final once the plan is active |
| Second base plan | `yearly`, auto-renewing, every year | |
| Grace period | 7 days, both | the plan stays on while Google tries the card again |
| Account hold | leave as it is | |
| Resubscribe | **off**, both | on by default. A purchase would begin outside the app, and our server could not tell for which family |
| New countries/regions | **off**, both | |
| Offers, free trial | none | |

*Save* and *Activate* are two steps. Until a base plan is active, nobody sees anything.

**Prices** are the owner's decision. Our proposal, as the buyer sees them: **1.99 € a month, 14.99 € a year.** The console wants them **without tax** and adds the tax itself, so type 1.65 and 12.45 and then look through the list of final prices per country. Google keeps 15 %. Of 1.99 € about 1.40 € are left before the owner's own taxes. The app shows the prices as Google sends them; the ones in the drawings are made up.

## 2. Switches around it

| Place | Setting |
|---|---|
| *Monetize with Play > Monetization setup > Subscription settings*, Pause | off |
| the same page, Real-time developer notifications | empty. Our server asks Google itself |
| *Merchandising and optimization* | confirm no suggestion |
| Promotion codes | none |
| *Manage account > Play apps settings > Monetization settings*, other ways of paying | join none |
| the same page, *License testing* | the e-mail list of all testers, **before** the first of them opens the purchase page. Whoever is missing there pays real money |
| the same page, *Payments profile* | **owner only**: name, address, bank account, tax form. The account number never passes through us |

## 3. Access for our server

A purchase counts only after our server has asked Google. Without its confirmation within three days Google pays the money back. The way there, once, and free:

1. In Google Cloud a project with nothing but the *Google Play Developer API* switched on. No Firebase, no billing account.
2. In it a service account without any role, and a key for it. **Ask the owner first**: a key is an access to their account.
3. *Users and permissions > Invite new users* with the address of the service account. Rights **for this app only**: *View financial data* and *Manage orders and subscriptions*. Never *Admin*.
4. The key goes into the server's variables on Railway and nowhere else; the downloaded file is deleted.

Do this some days before the first test purchase: other services that work this way tell their customers to wait up to 36 hours until Google accepts the key.

## 4. Test

For the people on the list a month lasts 5 minutes and a year 30, and after six renewals it ends. The cards offered are test cards.

- [ ] Buy monthly and yearly: the plan is on for everybody in the family within seconds.
- [ ] Cut the connection right after paying: the plan comes on at the next start, and nothing is paid twice.
- [ ] Refused card: 7 days of grace (5 minutes in the test), then the history is back to 48 hours; older days go after 3 more days.
- [ ] Cancel: the plan stays until the end of the time that is paid for.
- [ ] Somebody of 13 to 17 sees no price anywhere.
- [ ] A phone whose account is not on the list sees real prices. *Pause* and *Resubscribe* are always on for testers, so look there whether they are off.

## 5. What the purchase page must show

Without scrolling, in every language, also with large letters ([Google's rule](https://support.google.com/googleplay/android-developer/answer/9900533)):

- [ ] price and period on each of the two choices
- [ ] that it renews by itself, and where to cancel
- [ ] that everything else works without it: SOS, sirens, location, "How are you?"
- [ ] an X that closes it at once
- [ ] with the way to the terms and the privacy policy

And it never opens by itself, never next to an alert, and names no other way of paying.
