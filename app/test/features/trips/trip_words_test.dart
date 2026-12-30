import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/features/trips/data/trip_words.dart';

import '../../support/app.dart';
import 'trips.dart';

void main() {
  final family = FamilyState.fromJson(familyJson());
  final tr = FbFormat(FbLanguage.tr);
  final en = FbFormat(FbLanguage.en);

  /// Both languages in one line, without the marks that keep names in their direction.
  String both(TripWords Function(FbFormat format) words) => plain(
    [
      for (final format in [tr, en])
        switch (words(format)) {
          (:final title, line: null) => title,
          (:final title, :final line?) => '$title | $line',
        },
    ].join(' / '),
  );

  String seen(Json trip, {Json? question, Duration? position}) {
    final it = Trip.fromJson(trip);
    return both(
      (format) => format.trip(
        it,
        family.member(it.memberId)!,
        family: family,
        question: question == null ? null : Checkin.fromJson(question),
        seenAt: position == null ? null : shotTime.subtract(position),
      ),
    );
  }

  String mine(Json trip) {
    final it = Trip.fromJson(trip);
    return both(
      (format) => format.myTrip(it, [
        for (final id in it.followerIds) family.member(id)!,
      ]),
    );
  }

  const minute = Duration(minutes: 1);

  group('whoever may see somebody reads', () {
    testData('a sentence when we have a word for the goal', (time, app) {
      expect(
        seen(tripJson(remaining: 900), position: minute),
        'Mehmet 10:00 gibi evde | 900 m kaldı · 1 dk önce / '
        'Mehmet home around 10:00 | 900 m to go · 1 min ago',
      );
    });

    testData('the name of the goal first when the family has named it', (
      time,
      app,
    ) {
      expect(
        seen(
          tripJson(place: 'x', name: 'Kuzguncuk', kind: 'other'),
          position: minute,
        ),
        'Mehmet yolda | Kuzguncuk, 10:00 gibi · 6 km kaldı · 1 dk önce / '
        'Mehmet is on the way | '
        'Kuzguncuk, around 10:00 · 6 km to go · 1 min ago',
      );
      // Also when somebody calls their home something else: names get no endings.
      expect(
        seen(tripJson(name: 'Yazlık')),
        startsWith('Mehmet yolda | Yazlık, 10:00 gibi'),
      );
    });

    testData('no time as long as nobody knows one', (time, app) {
      expect(
        seen(tripJson(eta: null, remaining: null)),
        'Mehmet yolda | Ev / Mehmet is on the way | Home',
      );
      expect(
        seen(
          tripJson(
            eta: null,
            remaining: null,
            due: const Duration(minutes: 34),
          ),
        ),
        'Mehmet yolda | Ev, en geç 10:15 / '
        'Mehmet is on the way | Home, 10:15 at the latest',
      );
    });

    testData('that it takes longer, from five minutes on', (time, app) {
      expect(
        seen(tripJson(awaited: const Duration(minutes: -9), remaining: 900)),
        'Mehmet 10:00 gibi evde | 10 dk gecikecek · 900 m kaldı / '
        'Mehmet home around 10:00 | 10 min later · 900 m to go',
      );
      expect(
        seen(tripJson(awaited: const Duration(minutes: -16), remaining: 900)),
        startsWith('Mehmet 10:00 gibi evde | 900 m kaldı'),
      );
    });

    testData('that the phone is silent instead of a time nobody can keep', (
      time,
      app,
    ) {
      expect(
        seen(tripJson(silent: minute * 12, remaining: 900), position: minute),
        'Mehmet | Ulaşılamıyor, 12 dakikadır · evden 900 m / '
        'Mehmet | Unreachable, for 12 min · 900 m from home',
      );
    });

    final late = tripJson(
      status: 'late',
      awaited: minute * 25,
      remaining: 900,
      checkin: 'question',
    );
    Json question({
      Duration asked = const Duration(minutes: 5),
      String state = 'open',
      String? endedBy,
      Duration? ended,
      String? closedBy,
    }) => checkinJson(
      kind: 'trip_late',
      from: const [],
      to: 'mehmet',
      asked: asked,
      state: state,
      endedBy: endedBy,
      ended: ended,
      closedBy: closedBy,
    );

    testData('that they are late and were asked', (time, app) {
      expect(
        seen(late, question: question(), position: minute * 2),
        'Mehmet gecikti | İyi olup olmadığını sorduk · Konum 2 dk önce / '
        'Mehmet is late | We asked if all is well · Location 2 min ago',
      );
    });

    testData('that nobody answers', (time, app) {
      expect(
        seen(
          late,
          question: question(asked: minute * 10),
          position: minute * 2,
        ),
        'Mehmet yanıt vermiyor | 25 dk gecikti · Konum 2 dk önce / '
        'Mehmet is not answering | 25 min late · Location 2 min ago',
      );
      expect(
        seen({
          ...late,
          'silentSince': ago(minute * 12),
        }, question: question(asked: minute * 10)),
        startsWith(
          'Mehmet yanıt vermiyor | 25 dk gecikti · Ulaşılamıyor, 12 dakikadır',
        ),
      );
    });

    testData('that all is well, and how we know', (time, app) {
      expect(
        seen(
          late,
          question: question(state: 'ok', endedBy: 'answer', ended: minute * 3),
        ),
        'Mehmet iyi | 09:38 yanıt verdi · 900 m kaldı / '
        'Mehmet is OK | Answered at 09:38 · 900 m to go',
      );
      expect(
        seen(
          late,
          question: question(
            state: 'cancelled',
            endedBy: 'settled',
            ended: minute * 3,
            closedBy: 'nermin',
          ),
        ),
        startsWith('Mehmet iyi | Nermin: “Konuştum, iyi”, 09:38 · 900 m kaldı'),
      );
      expect(
        seen(
          late,
          question: question(
            state: 'cancelled',
            endedBy: 'settled',
            ended: minute * 3,
            closedBy: 'ayse',
          ),
        ),
        startsWith('Mehmet iyi | “Konuştum, iyi” dedin, 09:38'),
      );
    });

    testData('that help is needed', (time, app) {
      expect(
        seen(
          late,
          question: question(state: 'help', endedBy: 'answer', ended: minute),
          position: minute,
        ),
        'Mehmet yardım istiyor | Konum 1 dk önce / '
        'Mehmet needs help | Location 1 min ago',
      );
    });

    testData('nothing reassuring when a question ended without an answer', (
      time,
      app,
    ) {
      for (final (state, endedBy) in [
        ('expired', null),
        ('cancelled', 'sos'),
        ('ok', 'activity'),
      ]) {
        expect(
          seen(
            late,
            question: question(state: state, endedBy: endedBy, ended: minute),
          ),
          startsWith('Mehmet gecikti | 25 dk gecikti'),
          reason: '$state $endedBy',
        );
      }
      expect(seen(late), startsWith('Mehmet gecikti | 25 dk gecikti'));
    });

    testData('that they have arrived, but not for long that they are there', (
      time,
      app,
    ) {
      expect(
        seen(tripJson(status: 'arrived', ended: minute * 14)),
        'Mehmet evde | Yolculuk bitti, 09:27 / '
        'Mehmet is at home | Trip over, 09:27',
      );
      expect(
        seen(tripJson(status: 'arrived', ended: const Duration(hours: 2))),
        'Mehmet vardı | Ev · Yolculuk bitti, 07:41 / '
        'Mehmet has arrived | Home · Trip over, 07:41',
      );
      expect(
        seen(tripJson(status: 'arrived', ended: const Duration(hours: 20))),
        contains('Yolculuk bitti, dün 13:41'),
      );
    });

    testData('how a trip ended without an arrival', (time, app) {
      expect(
        seen(
          tripJson(
            status: 'ended',
            endedBy: 'traveller',
            ended: minute * 21,
            remaining: 900,
          ),
        ),
        'Mehmet yolculuğu bitirdi | 09:20 · evden 900 m / '
        'Mehmet ended the trip | 09:20 · 900 m from home',
      );
      expect(
        seen(
          tripJson(
            status: 'ended',
            endedBy: 'traveller',
            ended: minute * 21,
            name: 'Kuzguncuk',
            kind: 'other',
            remaining: 900,
          ),
        ),
        contains('09:20 · Kuzguncuk, 900 m kala'),
      );
      expect(
        seen(tripJson(status: 'ended', endedBy: 'time', ended: minute * 16)),
        'Mehmet | Yolculuk kapandı, varış görülmedi: 09:25 / '
        'Mehmet | Trip closed, no arrival seen: 09:25',
      );
    });
  });

  testData('a line begins with a capital, whatever stands first', (time, app) {
    final trip = Trip.fromJson(tripJson(remaining: 900));
    final words = FbFormat(
      FbLanguage.de,
    ).trip(trip, family.member(trip.memberId)!, seenAt: shotTime);
    expect(plain(words.line!), startsWith('Noch 900 m · '));
  });

  group('whoever is on the way reads', () {
    testData('how long it still takes, in steps of five minutes', (time, app) {
      expect(
        mine(tripJson(who: 'ayse', name: 'Kuzguncuk', kind: 'other')),
        startsWith(
          'Yaklaşık 20 dk | Kuzguncuk, 10:00 gibi · 6 km kaldı / '
          'About 20 min | Kuzguncuk, around 10:00 · 6 km to go',
        ),
      );
      expect(
        mine(tripJson(who: 'ayse', eta: const Duration(minutes: 2))),
        startsWith('Birkaç dakika | '),
      );
      // The estimate has passed and the next one has not come yet.
      expect(
        mine(tripJson(who: 'ayse', eta: const Duration(minutes: -6))),
        startsWith('Birkaç dakika | '),
      );
      expect(
        mine(tripJson(who: 'ayse', eta: null, remaining: null)),
        startsWith('Yoldasın | Ev'),
      );
    });

    testData('who has heard that it is over', (time, app) {
      expect(
        mine(
          tripJson(
            who: 'ayse',
            followers: ['nermin', 'mehmet'],
            status: 'arrived',
            ended: minute,
          ),
        ),
        'Vardın | Nermin ve Mehmet haber aldı / '
        'You have arrived | Nermin and Mehmet were told',
      );
      expect(
        mine(
          tripJson(
            who: 'ayse',
            followers: ['nermin'],
            status: 'ended',
            endedBy: 'time',
            ended: minute,
          ),
        ),
        'Yolculuk kapandı | Varışın görülmedi, Nermin haber aldı / '
        'The trip has closed | Your arrival was not seen, Nermin was told',
      );
      expect(
        mine(
          tripJson(
            who: 'ayse',
            status: 'ended',
            endedBy: 'traveller',
            ended: minute,
            remaining: 900,
          ),
        ),
        startsWith('Yolculuğu bitirdin | 09:40 · evden 900 m'),
      );
    });
  });
}
