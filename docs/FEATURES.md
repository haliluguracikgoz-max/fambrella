# Features and how they behave

Numbers follow the owner's list. This is the acceptance checklist for Android and later for iOS. Defaults are in **bold**; settings are per member unless noted.

**Signing in.** The person types an e-mail address, Resend sends a six-digit code, they type the code and are in. There is no password and no other way to sign in. The code lives 10 minutes, five tries, a new one can be asked for after 60 seconds. The phone stays signed in until the person signs out or removes the device from the list of their devices. Going on from the first screen accepts the terms, which are linked right there; the accepted version is kept.

**Words used below.** *Visible*: both people share with each other. *Exactly visible*: visible, and the person shares the exact position with the one who looks. *Close contacts*: the ordered members who hear first when something is wrong with a person (default: the family's owner; for the owner, the first adult). If nobody was chosen and Fambrella is off on the phone of that one, the next adult stands in, but only for alarms, the battery and a phone that cannot be reached: not for anything about health, and not for a siren that only close contacts may sound. *Critical*: sound and full-screen even when the phone is silent or on Do Not Disturb. This is kept for SOS, siren, "Yardım lazım", the alert of a safety timer and the last step of an unanswered question (for the close contacts, and for others only when none of these is reached, see 6), and on the person's own phone for the louder question and the timer that has run out. *Reached*: the person's main device really rang, or they answered on any device. That a phone has received something is not enough, because a phone in a drawer receives too.

**Several devices.** One is the *main device*: the phone the person signed in on last, a tablet only when they have no phone; they can choose another one. Position, battery, phone-off, unreachable and inactivity come from it alone, except that during an SOS the position comes from the device it was started on. Alerts, questions and sirens go to all devices of the person, and an answer on one ends them on the others. Every sign-in on another device is told at once to all devices that were signed in already, with model, time and a button that signs it out again; if it is the main device now, the message says that too ("Konumun artık Pixel 9 telefonundan paylaşılıyor"). An e-mail says that and when somebody signed in, for whoever has no other device or finds it signed out; which device it was stands only in the app, because somebody else may read the mails. The page of devices shows the new one lit, also one from the 30 days before the sign-in on this phone, until the person has said "Bendim" or has signed it out, the home screen has a banner until then, and one tap signs out all other devices. So nobody signs in unnoticed, and nobody has to look for it weeks later.

## 1. Live location, mutual and per person
- Every pair of members has its own switch. A and B see each other only while both directions are on. Switching mine off for B also hides B from me, and the app says so before I confirm.
- B sees "Ayşe konumunu kapattı" on Ayşe's row. No push is sent for switching off. What was recorded while sharing was off stays hidden, also when it is on again.
- While someone looks at the map, the phones they see report every **5 to 10 s**. Otherwise a phone reports while moving (about every 45 s or 75 m) and sends a sign of life every **15 min** when still.
- Positions older than 5 minutes show their age. When a phone has been silent for 30 minutes the row says when it was last seen.
- Nobody can switch or lock somebody else's sharing. When a *child* switches it off for an admin or makes it approximate, the admins are told, and the child reads that before confirming; the same when a child joins that way. Nothing is ever hidden from the person being located: an ongoing notification says that location is shared and with how many people, counting everybody who can see the position now, also approximately or for the length of a trip.

## 2. Medication
- A medicine has a name, dose text, times of day, days (daily, chosen weekdays, or every N days), start and optional end, note, and how many units are left and used per dose.
- The phone reminds on time even without internet, with **Aldım / Ertele (10 dk) / Atla** in the notification. "Ertele" happens on the phone alone and does not move the 30 minutes below.
- A dose not answered **30 min** after its time is *missed*: the person's close contacts are told once, with the medicine's name and time. If it is taken later, it counts as *late* and they are told that too.
- Taking a dose lowers the stock. When the stock covers **5 days** or less, the person and the close contacts are reminded once per box, and again when it covers 1 day. "Kutu yenilendi" adds units.
- **When Fambrella is off on the phones of all close contacts** ("The subscription"), the admins and caregivers whose app is on are told in their place, about a missed dose and about a low box. When there is none of them either, the rest of the family hears of a missed dose that the person does not answer and that a call would be good, and afterwards that it is no longer needed. Not a word says what about, because only those named below may know that somebody takes medicine; a low box is then told to the person alone. The page of a medicine says who is told now, and also when it is nobody.
- When the app of the person themselves is off, nothing reminds them, so nobody is told that a dose was missed, and no page says that it looks forgotten. Whoever may see the medicines reads that in the one notice that Fambrella is off, if the person has a medicine that would still ring, and on the pages of the medicines. Everybody else reads the notice without it.
- On a journey every dose moves to its time on the new clock. One that would come sooner than half its usual distance after the one before falls away, and the week says why.
- Whoever presses **Aldım** for a dose that a relative or another phone has marked as taken before reads by whom and when, so that nobody takes it twice.
- The person, admins and caregivers can edit, the close contacts can look. History shows taken, late, skipped and missed per day.

## 3. Siren
- Any adult can sound a siren on another member's phone, or on all, with a short message. It plays as an alarm at full volume, so it is heard in silent mode and on Do Not Disturb, vibrates and flashes the screen, and shows a full-screen card with who and why.
- It stops when the person answers (**Buradayım**), when the sender stops it, or after **60 s**; whoever has not answered is rung twice more, 2 and 4 minutes after the first time. With several people, one answer does not silence the others. Within 10 s the sender sees *çalıyor*, *yanıtlandı*, *çalmadı* (the phone has it but could not ring) or *ulaşılamadı*, and in the last two cases is offered a call or an SMS instead. A siren that could not be delivered still rings if the phone comes back within 10 minutes.
- Each person chooses who may do this: **everyone in the family**, close contacts, or nobody. They read that a siren rings at full volume, and make this choice, when they set up the phone, before the first siren can come. Limit: 5 sirens an hour per sender and target.
- Android's strictest mode, "total silence", mutes every alarm, ours too, and so does a Do Not Disturb in which alarms are switched off. "Koruma durumu" shows that in red, and the sender reads *çalmadı* and why.

## 4. Chat
- One family conversation and private ones between two members. Text, voice messages up to **2 min** (hold to record, slide to cancel, play at 1x, 1.5x, 2x, waveform), and one-tap quick replies the person can edit.
- Defaults: "Yoldayım", "Geldim", "5 dakikaya oradayım", "Seni arayacağım", "Tamam", "Şu an müsait değilim".
- Works offline: messages wait and send themselves once. Shows sent, delivered, read. A sender can delete their message for everyone. Somebody who joins later does not see what was written before.
- A message, a photo or a person can be reported from the message or the person's page. The report goes to us, never to the family's admin, and nobody in the family learns of it. A person can also be blocked in the private conversation; SOS, siren and location stay as they are, and the dialog says so. Reasons: insult or harassment, sexual content, harm to a child, danger, something else. With "danger" the dialog says first that nobody reads this at once, and shows the emergency number. Harm to a child is read first by us, within 24 hours.
  - After a report we can take away the message, the recording or the photo, suspend the account or close it (`server/scripts/reports.ts`). In the place of the message stands "Bu mesaj kaldırıldı", for its author too. Nobody in the family is told that there was a report, by whom, or that it was us who closed an account. Only whoever we suspend reads that it is because of a report, but not whose.

## 5. Emergency button
- Press and hold for **2 s**. The ring fills, the phone vibrates, releasing early cancels. Then the SOS is live at once: every family member gets a critical alert with name, place, map, **Geliyorum**, **Ara** and the local emergency number. Whoever has not reacted is alerted again after **1 min** and after **3 min**.
- While an SOS is live, the person's precise position goes to the whole family every 5 to 10 s, whatever the sharing switches say, and the person sees who has seen it and who is coming.
- The 112 shortcut opens the dialler with the emergency number of the country the phone is in (**112** where unknown).
- The person ends it with "Güvendeyim" (or "Yanlışlıkla bastım"); a phone with a screen lock asks for that first, so that nobody else ends it for them. For a *child* or an *elder* an admin can end it too, but never a silent one. Everyone is told who ended it and how; when it was not the person, the text says that the person has not confirmed. After **12 h** it ends by itself and everyone is told that nobody confirmed. Leaving the family, being removed, signing out or deleting the family does not end it, and whoever got it keeps it until it is over.
- If the family has verified e-mail addresses, they also get an e-mail; the person in danger never does.
- Afterwards the position and track of that time stay readable for those who could see them, like history. Nothing new is added.

## 6. Inactivity
- Off until switched on for a member. No sign of activity (unlocking, walking with the phone, a touch in the app) for **4 h** between **09:00 and 22:00** starts an escalation. Only the time between these hours counts, so the first question comes at 13:00 at the earliest:
  1. the person is asked "İyi misin?", again after 5 min with a louder sound;
  2. **10 min** after the first question without an answer: the close contacts;
  3. **20 min** after it: the whole family, and the close contacts once more, now critically. If none of them is *reached* within **20 s**, it is critical for the admins and caregivers; if there is none of these, or none of them is reached within **5 min**, for the whole family, and only then for a *child*.
- Only what a person does counts, never what appears on the screen by itself (`NATIVE.md`, "What counts as 'used the phone'"). Nobody can tell **who** does it: a phone that somebody else takes along or uses looks used, and the page where it is switched on says so.
- Any activity or answer ends it and tells whoever was already alerted. A phone without connection is reported as "telefonuna ulaşılamıyor", never as "hareketsiz": while it cannot be reached no question starts (10 applies), and when it is lost during a question the others are told exactly that.

## 7. "Nasılsın?" and "İyiyim"
- One tap asks a person or everyone. They answer **İyiyim** or **Yardım lazım** from the notification, the lock screen, the widget, the watch or the app.
- No answer: the question runs through the same steps as 6. The louder sound comes only from somebody who may also sound a siren there (3). Only an answer ends it; using the phone is none. When two people ask the same person it is one question, and both get the answer.
- **Yardım lazım** alerts the close contacts and whoever asked at once, critically, and offers to start an SOS. It never waits silently: when the server has not answered after **8 s**, or answers that the question is over, the phone starts the SOS by itself, because only that can also go out as an SMS, and nobody who asks for help may hear "too late".
- No alarm ends with nobody. When "Yardım lazım", step 2 of a question or the alert of a safety timer has reached none of its people after **20 s**, or none of them is in the family any more, it goes one circle further: chosen people, close contacts, whole family. "Yardım lazım" and the alert of a timer are critical in every circle.
- A question to somebody who is no longer in the family ends. It disappears from their phone, and whoever had been told that nobody answers reads that it is over and that there was no answer.
- Anyone can also send "İyiyim" to the family without being asked.

## 8. Arrivals and departures
- Places (home, school, work, other) have a name, a point and a radius (**150 m**, 100 to 1000). Everyone chooses for themselves whose arrival and departure at which place they want to hear about.
- Told within 2 minutes in normal conditions. Arriving is being inside and staying, so a walk or a bus past the school tells nobody anything. Jitter at the edge does not cause repeats: leaving needs a clear distance or two fixes in a row. Only exactly visible people can be followed, because an arrival gives the exact position away. On the place everybody can read who hears about their own coming and going.

## 9. Location history
- A day as a line on the map plus a list: stays (place, from, to) and moves (distance, duration, way of moving).
- **30 days** for everybody, then deleted. The server enforces it.
- Only the last known position stays longer: until there is a newer one, for 30 days at most. It is what a family needs when a phone has been silent for days.
- You only see the parts of the day during which the person was sharing the exact position with you. These stay visible when they switch it off later.

## 10. Low battery and phone off
- At **15 %** while not charging the close contacts are told, once per discharge. When the phone is switched off they are told with the last battery level and, if they may see it, the place.
- When nothing has been heard for **45 min** the person shows as unreachable; the close contacts are told if that is switched on for this person (**off**). While inactivity (6) is on for the person they are always told, during its hours: a phone that says nothing cannot notice a fall either. Somebody whose last device was signed out is unreachable from that moment.
- When a phone is off or cannot be reached and none of the close contacts is *reached* with this within **20 s**, the admins and caregivers are told; if there is none of these, or none of them is reached within **5 min**, the whole family. All of it is as quiet as for the close contacts: nobody is woken for an empty battery.

## 11. Approximate or timed sharing
- Per person: exact, approximate or off. Approximate shows a circle with a radius of about 1.5 km that does not move with small changes and is the same for everybody who sees it, so the true point cannot be worked out, not even by comparing.
- Any of the three can be set for a while: 1 hour, 4 hours, until tonight, or a chosen time, and returns by itself to the earlier setting.

## 12. Trips
- Choose a destination (a place or a point), who follows, and optionally an arrival time. Followers see the position, remaining distance and expected time, whatever the usual sharing setting, until the trip ends.
- On arrival the followers are told automatically and the trip ends. If the person is **15 min** later than the chosen arrival time, or without one than the time expected at the start, they are asked if they are OK, which runs through 6 and ends when they answer or arrive. The followers are the first to hear that there was no answer. **3 h** after the chosen or first expected arrival a trip ends by itself, and traveller and followers are told. It also ends when the traveller is no longer in the family, or none of the followers is, and is told in the same way: nobody goes on believing that somebody sees them, or that they see somebody.

## 13. Safety timer
- Set a time (15, 30, 60 min or any), a note, and whom to alert. It runs only once the server has it; without connection the screen says at once that it did not start. A warning comes 2 min before the end, also without internet.
- While it runs the phone reports its position even if the person shares with nobody. The server shows this to no one. Only the alert opens it, from the start of the timer, to the chosen people.
- If "İyiyim" is not pressed when the time is up, a loud reminder runs for **2 min**; then the chosen people get a critical alert with the live position. The server keeps the time, so it works even if the phone is off, in which case the last known position is sent. The alert is over with "İyiyim" or after 12 h, and those who were alerted are told. If none of the chosen people can be reached, the next circle (7) learns whose timer has run out, but not where the person is or what the note says.
- **Nobody switches it off for somebody else.** When the person is removed from the family, or somebody else deletes the family, the timer runs to its end, and those they have chosen are alerted as if nothing had happened. The phone of the person says so at once, with the names, and they can still end it. Whoever removed them is not told that a timer runs.
- When the person leaves by themselves, or deletes the account or the family, their timer ends. The page says so before, and the phone at once afterwards.
- When somebody who was chosen is no longer in the family, the others stay. When nobody is left, the close contacts are alerted instead, and the person is told at once who that is.

## 14. Car crash detection
- On only while driving. A strong impact followed by a sudden stop opens a full-screen **30 s** countdown with siren: "İyiyim" or "Yardım iste". No answer starts an SOS of kind *crash*, with SMS if there is no internet.
- Off by default, explained honestly: it can miss a crash and can be wrong.

## 15. Silent SOS
- Starts from the emergency sheet, a quick-settings tile, the watch, or holding the app icon. The phone of the person in danger makes no sound, no vibration and shows nothing that gives it away. Until it is over nothing that makes a sound reaches this phone, its ringer is silent as far as Android allows, and its ongoing notification stays as it was. The family sees "Arama, mesaj atma" and only then the position. Phones of the family within about 200 m make no sound and light up nothing, because the danger may stand next to them too: until they are unlocked they only say "Yeni bir mesajın var", without a name, and the page behind it says everything. If after 3 min no other phone has rung and nobody has looked, theirs sound like for any message, and once more after 10 min. The person reads on the page that ends it who is near and was only told silently.
- The danger can come from somebody in the family. So everyone can choose who gets their silent SOS: **the whole family** or chosen people; emergency contacts from outside the family are included unless taken off. Only the person can see or change this choice, no admin can, and nothing hints that there is one. Whoever was left out, in any of the person's families, finds no trace of the SOS, for them the phone looks as if it had lost its connection, and it looks the same on every other device the person is signed in on, because that may be in the wrong hands; whoever gets it sees who else did and that nobody else may hear of it. The page of this choice and the end of a silent SOS ask for the phone's own lock. On a phone the person signed in on less than 7 days ago the page stays closed and says the same to everybody, whether they have chosen or not, because somebody who reads their e-mails could have signed in there. The choice itself goes on. A loud SOS always goes to everyone.

## 16. Health card on the lock screen
- Blood type, allergies, conditions, medicines (from 2, if allowed), notes and emergency contacts with a call button. Readable without unlocking, from an entry on the lock screen. The person chooses whether it is shown there and what is on it. Works offline.

## 17. SOS by SMS
- If the SOS cannot reach the server within **8 s**, the phone sends an SMS with name, time and a map link to the emergency contacts and family phone numbers stored on the phone, then keeps trying the internet too. When there is nobody in the family the server could tell, the SMS goes out at once. The person sees which messages were sent. The same for a crash. Without the permission to send SMS, or in a build without it, the finished message opens and needs one tap, but never during a silent SOS, when nothing may appear on the screen. SMS are sent for nothing else, never to invite, remind or locate. For a silent SOS the SMS goes only to those who were chosen for it (15), and as long as the server could say who is near, not to them, because an SMS rings and shows the name.
- It also works the other way round: a family member whose phone does not ring within **20 s** gets the SOS as an SMS from the phone in danger. If nobody's phone rings by then, or nobody has reacted after **3 min**, the emergency contacts get it too. When no SMS can go out either, the screen says plainly that nobody knows yet and offers the emergency number.

## 18. Appointments and shared calendar
- Month and list view. An event has title, kind, date and time or all day, place, notes, people, repeat (daily, weekly, monthly, yearly) and reminders (**1 day and 1 hour before** for appointments). Changing a repeated event asks: only this one, this and the following, or all. Whoever made it, whoever is involved, admins and caregivers can change it.
- Reminders come on time without internet on the phones of the people involved, or of whoever made it when nobody is named.

## 19. Shopping and to-do lists
- Shared lists that update live. Items can have an amount, a person and a due date. Works offline and merges when back online; an older change never undoes a newer one. Assigned people are told; due items appear in Bugün.

## 20. Mood
- One of five faces a day with an optional note, visible to the family. A weekly strip per person. A low mood (1 or 2) is mentioned to the close contacts. An optional daily question at a chosen time.

## 21. Roles and big-button mode
- Roles: *owner*, *admin*, *adult*, *elder*, *child* (shown as "13–17 yaş"; the app is made for people from 13 on), *caregiver*.

| | owner, admin | adult | elder | child | caregiver |
|---|---|---|---|---|---|
| invite, remove, change roles | yes | no | no | no | no |
| edit places | yes | yes | no | no | no |
| edit others' medicines, health card | yes | own only | own only | own only | medicines |
| edit others' safety settings, close and emergency contacts, phone number | of children and elders | own only | own only | own only | emergency contacts of children and elders |
| siren | yes | yes | yes | not to other children | yes |
| calendar, lists, chat, check-in, SOS, mood | yes | yes | yes | yes | yes |

- The owner cannot be removed or get another role; only handing over changes that.
- *Child* and *elder* give others power over a person, so nobody can be turned into one: the role comes with the invite, where the person reads what it means before joining, or the person chooses it themselves. An *elder* can take it back alone at any time. A *child* becomes *adult* only through an admin and cannot choose *elder*. What an admin changes for somebody is told to that person, with the admin's name.
- Who may *see* what. Everybody else is refused, and finds nothing about it in lists, feed, Bugün and notifications either:

| | seen by |
|---|---|
| medicines, doses | the person, admins, caregivers, the person's close contacts |
| health card | the person, admins, caregivers |
| emergency contacts | the person; of children and elders also admins and caregivers |
| safety settings, "Koruma durumu" | the person, admins |
| trips | the traveller and the followers |
| safety timers | the person, and once it was alerted the people chosen for it |
| questions | who asked, who was asked, and whoever was told because nobody answered |
| sirens | the sender and those who were rung |
| a silent SOS | whoever was meant to get it |
| the choice who gets the silent SOS | the person alone |
| SOS, places, calendar, lists, mood, battery and state | the whole family |

- The big-button mode replaces the whole interface with four to six large tiles. It can be switched on by the person or by an admin for them, and is suggested for *elder*.

## 22. Widget and watch
- Home-screen widgets: a small SOS, and a wide one with the family (avatar, place, age of the position) plus **İyiyim** and **SOS**.
- Watch app (Wear OS): SOS by holding, silent SOS, İyiyim, answering "Nasılsın?", the family list, siren and alerts on the wrist, a tile and a complication.

## 23. Adding people to the family
- Only adults found a family. Whoever is in one as 13–17, or was in the last one they left, is refused with a sentence that says what to do instead. We ask nobody their age, so somebody who has never joined a family is not known to us as a child.
- An admin invites by link, QR code, six-character code or e-mail, choosing the role, optionally preparing the person's name first. An invite works once and for **48 h**; it can be withdrawn. The code alone is the key, also when it was sent to one address and is opened with another; so it carries every role except *owner* and *admin*. Somebody becomes admin after joining. An invite ends when the person who made it leaves, is removed or is no longer an admin.
- The invited person signs in with their e-mail, sees who invites them to which family, chooses with whom to share location, and joins. Everyone is told, and the message says in the same breath whether this person can see my position once they share theirs, and opens the sharing screen.
- Towards a new member everybody starts with the most careful setting they have towards any other member, caregivers aside, so with exact sharing if they never limited anything; a pause that is running counts for the new member too and ends for them like for the others; towards a *caregiver* everybody starts with off. Otherwise a second address of the same person would bring back a position that was switched off.
- People can leave; admins can remove; the owner can hand over ownership. A person can belong to more than one family. Whoever is removed, and everybody when a family is deleted, is told at once that an SOS no longer reaches anybody there.

## The subscription
- **The first 7 days are free**, with everything and without a card. They begin with the first sign-in of an e-mail; there is one trial per e-mail, also after the account was deleted and made again. After that a subscription is needed: **4.99 USD a year**, in the currency and at the price that the store shows. It renews itself until it is cancelled in the store.
- **It belongs to the account**, that is to the e-mail: on every phone where somebody signs in with it, the app is licensed. Everybody in a family has their own, a *child* too; there is no plan for families and no smaller version for free.
- **A single year** at the same price, bought once and not renewing itself, is there for whoever cannot take a subscription: Google lets a teenager ask a parent for a purchase inside an app, but not for a subscription that renews, and one Google account can hold the subscription only once. The role *child* is offered the single year; others see it when their Google account has the subscription already. It counts from the end of what the account still has.
- While the app is tried out before its publication the seven days can begin later than the first sign-in (`LICENCE_OPEN_UNTIL`), never earlier. Whoever was there before that day has seven days from it.
- Only the server decides. A phone without a connection never locks itself, and nobody loses protection because a payment is being retried or RevenueCat does not answer, for 3 days at the most.
- When the time is over, these stay open: signing in and out, the page of the subscription, help, legal texts, export, leaving a family, deleting the account and the emergency number. SOS keeps working in both directions, and the sirens of the family still ring on this phone (`LICENCE_ALARMS=open`); sounding a siren on somebody else's phone needs the subscription. What was running (an SOS, a timer, a trip, a question) runs to its end.
- The others see at once that Fambrella is off on this person's phone, without a word about money, and are told once. Inactivity (6) and questions (7) do not run for them, and nobody may believe they do. Their own phone, widgets and watch say plainly that they are off.
- It is said in time: a quiet line in the settings during the trial, a message two days before the end and on the last day, never beside or during an alarm.
- Payments run through Google Play (later the App Store) and RevenueCat, which only gets a number that tells nothing about the person: never a name, an e-mail or a position.

## Across all features
- **Bugün** gathers today's doses, appointments, due tasks, running trips and timers. **Akış** (feed) lists what happened in the family, limited to what each person may see.
- **Koruma durumu** shows whether this phone can really do its job (running without battery limits and connected to the family, location in the background, notifications, exact alarms, siren over silent mode, full-screen alerts, not put to sleep when it is not opened for months, SMS), with one tap to fix each. Admins see it for members too, because a siren that cannot ring is worse than none.
- **Korumayı durdur**: at the end of "Koruma durumu", which the ongoing notification opens, the person can stop, after the phone's own lock, the connection, location and everything else on this phone until they switch it on again. They read what then no longer works and who is told. The family sees "Koruma kapalı" in the person's line and nobody is alarmed, except that the close contacts are told while inactivity (6) is on for the person, because that watch has ended. Reminders of one's own still ring. An SOS works all the same, and when it is over the protection is stopped again, so that nobody's position comes back without their doing. When a *child* stops it, the admins are told, as with sharing.
- **Permissions** are asked for one by one, each in its place, and whoever refuses can still use everything that works without it. Directly before Android's **first** question about the position comes one screen of our own with two steps, first the position while the app is used, then the background: it says that Fambrella collects the location, also when the app is closed or not in use, names every feature that uses it, and contains nothing else. Its wording is binding (`PLAY.md` 5.1); the other texts in `PLAY.md` 5 stand directly before the question they belong to.
- **Health data** (medicines, health card, mood) is stored only after the person said yes to exactly that, once, on a screen of its own. When somebody else enters it for them, their own phone asks, and a no deletes it.
- Notification choices per kind; SOS, sirens, questions and safety timers cannot be switched off.
- Export of one's data and deletion of the account, inside the app; deletion also from the website without the app. An owner whose family has other members is offered both ways out in the same flow: handing it over or deleting it.
  Deletion takes everything away from our server at once: profile, photo, phones, positions, health data, messages and recordings, also from the chats of the others. While an SOS of the person is open it waits for its end. **This stays, and nothing else** (the website and the store say the same):
  - **That they have left**, with their name: 7 days, in the feed and the notifications of the family, then the entry is gone. Whoever relied on them has to learn who can no longer help, and "somebody has left" would not tell them.
  - **What belongs to the family or to somebody else**, without a word about who made it: places, lists, appointments with others, medicines entered for somebody else. Until the family deletes it.
  - **What is about somebody else and names them**: what others wrote themselves, whom the phone of somebody else sent an SMS in an SOS, who ended the SOS of a child, who removed somebody. As long as it is kept for that person: 90 days in notifications and for an SOS, a message in the chat until it is deleted.
  - **What is already on its way to the phone of somebody else**, for example that an alarm is over: 5 days at most.
  - **A report to us**, without the name of whoever deleted the account, but with the words, the photo or the recording that was reported: until 90 days after we have decided, a year at most. Otherwise whoever is reported could make it disappear.
  - **The licence**: an id that cannot be turned back into the e-mail, the dates and the ids of the purchases, until a year after its end. What was paid is still there when somebody comes back, and there is no second trial. The store and RevenueCat keep the purchase by their own rules; a subscription has to be cancelled in the store.
  - **Backups** of the whole database, which nobody reads and which exist only for an accident: up to 30 days. If one is ever used, deleted accounts are deleted again before anybody can get in, nobody sees anybody until each person has chosen it anew, and everybody has to sign in again (`server/README.md`).
  - **What makes sure of that**: that an account was deleted or suspended, a family left, a role changed, somebody left out of a silent SOS the consent for health data taken back, or a message or photo removed by us. Only the moment and random ids, which mean nothing without the database or a backup of it, in a place of its own: 35 days, longer than any backup.
  - **The mails we have sent**, with the address, at Resend, which sends them for us: 30 days.
  - **The log of the calls to our server**, which Railway keeps: IP address, path and kind of device, and nothing that says whose they are: up to 30 days.
