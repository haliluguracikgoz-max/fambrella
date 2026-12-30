# Child safety standards

*App content > Child safety standards.* **We will probably never see this form:** it is for apps in the categories *Social* and *Dating* and for anonymous or random chat ([Google's page](https://support.google.com/googleplay/android-developer/answer/14747720)). Ours is *Lifestyle*, and everybody in it has been invited by somebody they know. If it appears all the same:

| Asked for* | Answer |
|---|---|
| Address of the published standards | `https://www.fambrella.online/en/terms#rules` |
| A way to report inside the app | **Yes**: hold a message, or open a person's page, then *Report* |
| Acting on abuse material | **Yes**: such a report is looked at within 24 hours, the material is taken away, the account suspended or closed and the case reported to the authorities. |
| Keeping the laws on child safety | **Yes** |
| Contact | name and address of the person who reads the reports: only in the console, **never here** |

\* From the help page; we have not seen the form itself.

The section of our terms is enough by Google's own words: a page that opens everywhere, speaks of the abuse of children and names the app. If Google wants more, this text goes on the website as a page of its own, English first:

> **Child safety standards of Fambrella**
>
> Fambrella does not tolerate the sexual abuse or exploitation of children in any form.
>
> **What is forbidden.** Nobody may use Fambrella to make, send, keep or ask for sexual material of children, to approach a child for sexual purposes, or to blackmail, trade or threaten a child. This applies to messages, recordings, photos, names and notes.
>
> **How the app is built.** People join a family only with an invitation from one of its admins that works once and ends after 48 hours. There are no public profiles, no search for people and no chat with strangers. Fambrella is for people from 13 on. Whoever invites somebody aged 13 to 17 confirms to be the parent or guardian.
>
> **How to report.** In the app, hold a message or open the person's page and choose "Report", or write to support@fambrella.online. The report comes to us, not to the family, and nobody in the family learns of it. If a child is in danger now, call the police first.
>
> **What we do.** A person reads every report, those about a child first and within 24 hours. We take the material away, suspend or close the account and report the case to the authorities.

**How it is done:** `server/scripts/reports.ts` shows a report, removes the message, the recording or the photo (`remove`), suspends an account (`suspend`) or closes it (`close-account`). The first call says what would happen, `--yes` does it. A copy stays in the report for the authorities: until 90 days after our decision, a year at most, as the privacy policy says. When an account is closed the report loses the name of the person, so **what the authorities need is written down before**. Reporting to them is done by a person; no program does it.

Two sentences are missing on purpose, because they would not be true: that we search messages by ourselves, and that we report to one certain authority in the USA.
