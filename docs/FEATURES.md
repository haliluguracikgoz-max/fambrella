# Features and how they behave

Numbers follow the owner's list. This is the acceptance checklist for Android and later for iOS. Defaults are in **bold**; settings are per member unless noted.

**Signing in.** The person types an e-mail address, Resend sends a six-digit code, they type the code and are in. There is no password and no other way to sign in. The code lives 10 minutes, five tries, a new one can be asked for after 60 seconds. The phone stays signed in until the person signs out or an admin removes the device.

**Words used below.** *Visible*: both people share with each other. *Close contacts*: the ordered members who hear first when something is wrong with a person (default: the family's owner; for the owner, the first adult). *Critical*: sound and full-screen even when the phone is silent or on Do Not Disturb.

## 1. Live location, mutual and per person
- Every pair of members has its own switch. A and B see each other only while both directions are on. Switching mine off for B also hides B from me, and the app says so before I confirm.
- B sees "Ayşe konumunu kapattı" on Ayşe's row. No push is sent for switching off.
- While someone looks at the map, the phones they see report every **5 to 10 s**. Otherwise a phone reports while moving (about every 45 s or 75 m) and sends a sign of life every **15 min** when still.
- Positions older than 5 minutes show their age. When a phone has been silent for 30 minutes the row says when it was last seen.
- For a member with the role *child*, an admin can lock sharing on. The child always sees that it is locked and by whom. Nothing is ever hidden from the person being located: an ongoing notification says that location is shared and with how many people.

## 2. Medication
- A medicine has a name, dose text, times of day, days (daily, chosen weekdays, or every N days), start and optional end, note, and how many units are left and used per dose.
- The phone reminds on time even without internet, with **Aldım / Ertele (10 dk) / Atla** in the notification.
- A dose not answered **30 min** after its time is *missed*: the person's close contacts are told once, with the medicine's name and time. If it is taken later, they are told that too.
- Taking a dose lowers the stock. When the stock covers **5 days** or less, the person and the close contacts are reminded once per box, and again when it covers 1 day. "Kutu yenilendi" adds units.
- The person, admins and caregivers can edit. History shows taken, late, skipped and missed per day.

## 3. Siren
- Any adult can sound a siren on another member's phone, or on all, with a short message. It plays on the alarm channel at full volume, ignores silent mode and Do Not Disturb, vibrates and flashes the screen, and shows a full-screen card with who and why.
- It stops when the person answers (**Buradayım**), when the sender stops it, or after **60 s**; it then repeats twice at one-minute gaps if nobody answered. The sender sees *ulaştı*, *çalıyor*, *yanıtlandı* or *ulaşılamadı* within 10 s, and in the last case is offered a call or an SMS instead. A siren that could not be delivered still rings if the phone comes back within 10 minutes.
- Each person chooses who may do this: **everyone in the family**, close contacts, or nobody. Limit: 5 sirens an hour per sender and target.

## 4. Chat
- One family conversation and private ones between two members. Text, voice messages up to **2 min** (hold to record, slide to cancel, play at 1x, 1.5x, 2x, waveform), and one-tap quick replies the person can edit.
- Defaults: "Yoldayım", "Geldim", "5 dakikaya oradayım", "Seni arayacağım", "Tamam", "Şu an müsait değilim".
- Works offline: messages wait and send themselves once. Shows sent, delivered, read. A sender can delete their message for everyone.

## 5. Emergency button
- Press and hold for **2 s**. The ring fills, the phone vibrates, releasing early cancels. Then the SOS is live at once: every family member gets a critical alert with name, place, map, **Geliyorum**, **Ara** and the local emergency number.
- While an SOS is live, the person's precise position goes to the whole family every 5 to 10 s, whatever the sharing switches say, and the person sees who has seen it and who is coming.
- The 112 shortcut opens the dialler with the emergency number of the country the phone is in (**112** where unknown).
- The person ends it with "Güvendeyim" (or "Yanlışlıkla bastım"); an admin can end it too. Everyone is told how it ended.
- If the family has verified e-mail addresses, they also get an e-mail.

## 6. Inactivity
- Off until switched on for a member. No sign of activity (unlocking, steps, movement, using the app) for **4 h** between **09:00 and 22:00** starts an escalation:
  1. the person is asked "İyi misin?", again after 5 min with a louder sound;
  2. **10 min** without an answer: the close contacts;
  3. **10 more min**: the whole family.
- Any activity or answer ends it and tells whoever was already alerted. A phone without connection is reported as "telefonuna ulaşılamıyor", never as "hareketsiz".

## 7. "Nasılsın?" and "İyiyim"
- One tap asks a person or everyone. They answer **İyiyim** or **Yardım lazım** from the notification, the lock screen, the widget, the watch or the app.
- No answer: the question runs through the same steps as 6.
- **Yardım lazım** alerts the close contacts at once, critically, and offers to start an SOS.
- Anyone can also send "İyiyim" to the family without being asked.

## 8. Arrivals and departures
- Places (home, school, work, other) have a name, a point and a radius (**150 m**, 100 to 1000). Everyone chooses for themselves whose arrival and departure at which place they want to hear about.
- Told within 2 minutes in normal conditions. Jitter at the edge does not cause repeats: leaving needs a clear distance or two fixes in a row. Only visible people can be followed.

## 9. Location history
- A day as a line on the map plus a list: stays (place, from, to) and moves (distance, duration, way of moving).
- Free plan: today and yesterday, kept 48 h. Paid plan ("Fambrella Plus"): 30 days. The server enforces it.
- You only see the parts of the day during which the person was sharing with you.

## 10. Low battery and phone off
- At **15 %** while not charging the close contacts are told, once per discharge. When the phone is switched off they are told with the last battery level and place.
- When nothing has been heard for **45 min** the person shows as unreachable; close contacts are told if they asked for that.

## 11. Approximate or timed sharing
- Per person: exact, approximate or off. Approximate shows a circle of about 1.5 km that does not move with small changes, so the true point cannot be worked out.
- Any of the three can be set for a while: 1 hour, 4 hours, until tonight, or a chosen time, and returns by itself to the earlier setting.

## 12. Trips
- Choose a destination (a place or a point), who follows, and optionally an arrival time. Followers see the position, remaining distance and expected time, whatever the usual sharing setting, until the trip ends.
- On arrival the followers are told automatically and the trip ends. If the person is **15 min** later than expected they are asked if they are OK, which runs through 6.

## 13. Safety timer
- Set a time (15, 30, 60 min or any), a note, and whom to alert. A warning comes 2 min before the end.
- If "İyiyim" is not pressed when the time is up, a loud reminder runs for **2 min**; then the chosen people get a critical alert with the live position. The server keeps the time, so it works even if the phone is off, in which case the last known position is sent.

## 14. Car crash detection
- On only while driving. A strong impact followed by a sudden stop opens a full-screen **30 s** countdown with siren: "İyiyim" or "Yardım çağır". No answer starts an SOS of kind *crash*, with SMS if there is no internet.
- Off by default, explained honestly: it can miss a crash and can be wrong.

## 15. Silent SOS
- Starts from the emergency sheet, a quick-settings tile, the widget, the watch, or holding the app icon. The phone of the person in danger makes no sound, no vibration and shows nothing that gives it away. The family sees "Sessiz SOS: arama, mesaj atma" and only then the position.

## 16. Health card on the lock screen
- Blood type, allergies, conditions, medicines (from 2, if allowed), notes and emergency contacts with a call button. Readable without unlocking, from an entry on the lock screen. The person chooses whether it is shown there and what is on it. Works offline.

## 17. SOS by SMS
- If the SOS cannot reach the server within **8 s**, the phone sends an SMS with name, time and a map link to the emergency contacts and family phone numbers stored on the phone, then keeps trying the internet too. The person sees which messages were sent. The same for a crash.
- It also works the other way round: a family member whose phone does not answer within **20 s** gets the SOS as an SMS from the phone in danger.

## 18. Appointments and shared calendar
- Month and list view. An event has title, kind, date and time or all day, place, notes, people, repeat (daily, weekly, monthly, yearly) and reminders (**1 day and 1 hour before** for appointments).
- Reminders come on time without internet on the phones of the people involved.

## 19. Shopping and to-do lists
- Shared lists that update live. Items can have an amount, a person and a due date. Works offline and merges when back online. Assigned people are told; due items appear in Bugün.

## 20. Mood
- One of five faces a day with an optional note, visible to the family. A weekly strip per person. A low mood (1 or 2) is mentioned to the close contacts. An optional daily question at a chosen time.

## 21. Roles and big-button mode
- Roles: *owner*, *admin*, *adult*, *elder*, *child*, *caregiver*.

| | owner, admin | adult | elder | child | caregiver |
|---|---|---|---|---|---|
| invite, remove, change roles | yes | no | no | no | no |
| edit places | yes | yes | no | no | no |
| edit others' medicines, health card, safety settings | yes | own only | own only | own only | medicines, calendar |
| siren | yes | yes | yes | family adults | yes |
| calendar, lists, chat, check-in, SOS, mood | yes | yes | yes | yes | yes |

- The big-button mode replaces the whole interface with four to six large tiles. It can be switched on by the person or by an admin for them, and is suggested for *elder*.

## 22. Widget and watch
- Home-screen widgets: a small SOS, and a wide one with the family (avatar, place, age of the position) plus **İyiyim** and **SOS**.
- Watch app (Wear OS): SOS by holding, silent SOS, İyiyim, answering "Nasılsın?", the family list, siren and alerts on the wrist, a tile and a complication.

## 23. Adding people to the family
- An admin invites by link, QR code, six-character code or e-mail, choosing the role, optionally preparing the person's name first. An invite works once and for **48 h**; it can be withdrawn.
- The invited person signs in with their e-mail, sees who invites them to which family, chooses with whom to share location, and joins. Everyone is told.
- People can leave; admins can remove; the owner can hand over ownership. A person can belong to more than one family.

## Across all features
- **Bugün** gathers today's doses, appointments, due tasks, running trips and timers. **Akış** (feed) lists what happened in the family, limited to what each person may see.
- **Koruma durumu** shows whether this phone can really do its job (running without battery limits and connected to the family, location in the background, notifications, exact alarms, siren over silent mode, full-screen alerts, battery limits, SMS, motion), with one tap to fix each. Admins see it for members too, because a siren that cannot ring is worse than none.
- Notification choices per kind; emergencies cannot be switched off.
- Export of one's data and deletion of the account, inside the app.
