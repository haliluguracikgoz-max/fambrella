import 'package:clock/clock.dart';

import '../features/history/days.dart';
import '../support/app.dart';

void main() {
  setUpAll(FbFormat.prepare);

  void at(DateTime now, String what, void Function() body) =>
      test(what, () => withClock(Clock.fixed(now), body));

  final thisMorning = shotTime;
  final format = FbFormat(FbLanguage.tr);
  List<String> words(HistoryDay day) => [
    for (final part in day.parts)
      '${format.clock(part.from)} ${format.dayPart(part, const [])}',
  ];

  at(thisMorning, 'tells a day from the night to the evening', () {
    expect(words(mehmetYesterday().decoded), [
      '00:00 Ev',
      '08:12 Araçla 6,9 km',
      '09:04 İş',
      '17:38 Yürüyerek 1,2 km',
      '17:56 Kayıt yok',
      '18:12 Araçla 3,4 km',
      '18:41 Ev',
    ]);
  });

  at(thisMorning, 'tells one way after the other, as one line', () {
    final day = onFootAndByFerry().decoded;
    expect(words(day), [
      '00:00 Ev',
      '08:12 Yürüyerek 1,4 km',
      '08:33 Araçla 4,6 km',
      '08:55 Yürüyerek 1 km',
      '09:10 İş',
    ]);
    expect(day.ways, hasLength(1));
    // Both have the position at which one becomes the other, and nothing more.
    expect(day.along(day.known[1]).toSet(), toWork.sublist(0, 3).toSet());
    expect(day.along(day.known[2]).toSet(), toWork.sublist(2, 7).toSet());
  });

  at(thisMorning, 'somebody is on the way since the door, not the bus', () {
    DateTime? since(void Function(Recorded day) record) {
      final recorded = Recorded(todayDay);
      record(recorded);
      return recorded.decoded.onTheWaySince?.toLocal();
    }

    void onFootThenByBus(Recorded day) => day
      ..move('09:05', '09:20', 1100, 'walking', toWork.sublist(0, 3))
      ..move('09:20', '09:40', 4100, 'vehicle', toWork.sublist(2, 6));

    expect(
      since((day) {
        day.stay('00:00', '09:05', at: homeAt, place: homePlace);
        onFootThenByBus(day);
      }),
      DateTime(2026, 12, 30, 9, 5),
    );
    // Before a silence somebody may have been anywhere.
    expect(
      since((day) {
        day.move('08:00', '08:10', 900, 'walking', toWork.sublist(0, 3));
        onFootThenByBus(day);
      }),
      DateTime(2026, 12, 30, 9, 5),
    );
    expect(since(onFootThenByBus), DateTime(2026, 12, 30, 9, 5));
    expect(
      since(
        (day) => day
          ..move('08:10', '08:52', 900, 'walking', toWork.sublist(0, 3))
          ..stay('08:52', '09:41', at: workAt),
      ),
      isNull,
    );
  });

  at(
    thisMorning,
    'counts every place once and lights the longest one outside',
    () {
      final day = mehmetYesterday().decoded;
      expect([for (final stay in day.places) stay.place!.name], ['Ev', 'İş']);
      expect(day.mainStay!.place!.name, 'İş');

      final atHome = (Recorded(
        yesterday,
      )..stay('00:00', '24:00', at: homeAt, place: homePlace)).decoded;
      expect(atHome.mainStay!.place!.name, 'Ev');
    },
  );

  at(thisMorning, 'knows what began the day before and what goes on', () {
    final day = mehmetYesterday().decoded;
    expect(
      [for (final part in day.known) day.beganBefore(part)],
      [
        true, false, false, false, false, false, //
      ],
    );
    expect(
      [for (final part in day.known) day.goesOn(part)],
      [
        false, false, false, false, false, true, //
      ],
    );
  });

  at(thisMorning, 'a day is whole only when nothing in it is unknown', () {
    HistoryDay day(void Function(Recorded day) record) {
      final recorded = Recorded(yesterday);
      record(recorded);
      return recorded.decoded;
    }

    expect(
      day(
        (d) => d.stay('00:00', '24:00', at: homeAt, place: homePlace),
      ).wholeDay,
      isNotNull,
    );
    expect(
      day(
        (d) => d.stay('00:00', '21:00', at: homeAt, place: homePlace),
      ).wholeDay,
      isNull,
      reason: 'silent since 21:00',
    );
    expect(
      day(
        (d) => d.stay('10:00', '24:00', at: homeAt, place: homePlace),
      ).wholeDay,
      isNull,
      reason: 'nothing is known about the morning',
    );
    expect(
      day(
        (d) => d
          ..stay('00:00', '12:00', at: homeAt, place: homePlace)
          ..move('12:00', '12:40', 2100, 'walking', toTheBridge)
          ..stay('12:40', '24:00', at: homeAt, place: homePlace),
      ).wholeDay,
      isNull,
      reason: 'there was a walk',
    );
  });

  at(thisMorning, 'a silence is a line of its own, a short one is not', () {
    HistoryDay until(String end) => (Recorded(
      todayDay,
    )..stay('00:00', end, at: homeAt, place: homePlace)).decoded;
    expect(words(until('09:10')), ['00:00 Ev']);
    expect(words(until('08:40')), ['00:00 Ev', '08:40 Kayıt yok']);

    final lateStart = (Recorded(
      yesterday,
      availableFrom: DateTime(2026, 12, 28),
    )..stay('10:00', '24:00', at: homeAt, place: homePlace)).decoded;
    expect(words(lateStart), ['00:00 Kayıt yok', '10:00 Ev']);
  });

  at(
    thisMorning,
    'knows what goes on now, until it has been silent too long',
    () {
      HistoryDay until(String end) => (Recorded(
        todayDay,
      )..stay('00:00', end, at: homeAt, place: homePlace)).decoded;
      expect(until('09:10').latest, isA<Stay>());
      expect(until('08:40').latest, isNull);
      expect(Recorded(todayDay).decoded.latest, isNull);
    },
  );

  at(thisMorning, 'nothing is missing before somebody has joined', () {
    final first = (Recorded(
      yesterday,
      availableFrom: yesterday,
    )..stay('10:00', '24:00', at: homeAt, place: homePlace)).decoded;
    expect(words(first), ['10:00 Ev']);
    expect(first.beganBefore(first.known.first), isFalse);
  });

  at(thisMorning, 'the line ends where nothing is known, and begins again', () {
    final [first, second] = mehmetYesterday().decoded.ways;
    expect([first.startsInDark, first.endsInDark], [false, true]);
    expect([second.startsInDark, second.endsInDark], [true, false]);
    expect(first.points.last, toTheBridge.last);
    expect(second.points.first, fromTheStation.first);
  });

  at(
    thisMorning,
    'somebody who was silent at home has not vanished on the way',
    () {
      final day =
          (Recorded(yesterday)
                ..stay('00:00', '08:00', at: homeAt, place: homePlace)
                ..stay('10:00', '24:00', at: homeAt, place: homePlace))
              .decoded;
      expect(words(day), ['00:00 Ev', '08:00 Kayıt yok', '10:00 Ev']);
      for (final way in day.ways) {
        expect([way.startsInDark, way.endsInDark], [false, false]);
      }
    },
  );

  at(thisMorning, 'finds a stay again after the day has grown', () {
    final day = mehmetToday().decoded;
    final unnamed = day.known[2] as Stay;
    final grown =
        (Recorded(todayDay)
              ..stay('00:00', '08:36', at: homeAt, place: homePlace)
              ..stay('08:51', '09:20', at: toWork[2])
              ..stay('09:30', '09:41', at: workAt, place: workPlace))
            .decoded;
    expect(grown.stayAt(unnamed.middle), grown.known[1]);
    expect(grown.stayAt(DateTime(2026, 12, 30, 9, 25)), isNull);
  });

  at(thisMorning, 'an unnamed place is so far from the nearest home', () {
    final stay = mehmetToday().decoded.known[2];
    const homes = [
      Place(
        id: 'home',
        name: 'Ev',
        kind: PlaceKind.home,
        at: homeAt,
        radiusM: 150,
      ),
      Place(
        id: 'summer',
        name: 'Yazlık',
        kind: PlaceKind.home,
        at: GeoPoint(40.9, 29.3),
        radiusM: 150,
      ),
    ];
    expect(format.dayPart(stay, homes), 'Evden 1,4 km');
    expect(format.dayPart(stay, const []), 'Adsız yer');
  });

  group('the title', () {
    final mehmet = Member.fromJson(memberJson('mehmet'));
    String title(HistoryDay day, {bool isMe = false, FbLanguage? language}) =>
        FbFormat(language ?? FbLanguage.tr).dayTitle(day, mehmet, isMe: isMe);

    at(thisMorning, 'counts the places', () {
      expect(title(mehmetYesterday().decoded), 'Mehmet dün 2 yerdeydi');
      expect(title(mehmetToday().decoded), 'Mehmet bugün 2 yerdeydi');
      expect(title(mehmetToday().decoded, isMe: true), 'Bugün 2 yerdeydin');
      expect(
        title(mehmetYesterday().decoded, language: FbLanguage.en),
        'Mehmet was at 2 places',
      );
    });

    at(thisMorning, 'says "all day" only when it is known', () {
      HistoryDay at(DateTime day, (String, String, String) place, String end) =>
          (Recorded(
            day,
            availableFrom: DateTime(2026, 12, 20),
          )..stay('00:00', end, at: homeAt, place: place)).decoded;
      final monday = DateTime(2026, 12, 28);

      expect(
        title(at(yesterday, homePlace, '24:00')),
        'Mehmet dün hep evdeydi',
      );
      expect(
        title(at(todayDay, homePlace, '09:40')),
        'Mehmet bugün hep evdeydi',
      );
      expect(title(at(monday, workPlace, '24:00')), 'Mehmet hep işteydi');
      expect(
        title(at(yesterday, schoolPlace, '24:00'), isMe: true),
        'Dün hep okuldaydın',
      );
      expect(title(at(yesterday, homePlace, '20:00')), 'Mehmet dün 1 yerdeydi');
      // A name of the family never meets a suffix.
      expect(
        title(at(yesterday, ('home', 'Yuvamız', 'home'), '24:00')),
        'Mehmet dün 1 yerdeydi',
      );
      expect(
        title(at(todayDay, homePlace, '09:40'), language: FbLanguage.en),
        'Mehmet has been at home all day',
      );
    });

    at(thisMorning, 'also of a day that was only a way', () {
      final day = (Recorded(
        todayDay,
      )..move('08:12', '09:41', 60000, 'vehicle', toWork)).decoded;
      expect(title(day), 'Mehmet bugün yoldaydı');
      expect(title(day, isMe: true), 'Bugün yoldaydın');
    });
  });

  testData(
    'today is read again when somebody moves, but not with every point',
    (time, app) {
      teachDays(app, 'mehmet', [mehmetToday().json, mehmetYesterday().json]);
      const path = 'GET $familyPath/members/mehmet/history';
      app.read(liveProvider).start();
      final today = app.container.listen(
        historyProvider((memberId: 'mehmet', day: todayDay)),
        (_, _) {},
      );
      final before = app.container.listen(
        historyProvider((memberId: 'mehmet', day: yesterday)),
        (_, _) {},
      );
      time.elapse(const Duration(seconds: 2));
      expect(today.read().value!.value.known, hasLength(4));
      expect(before.read().value!.value.known, hasLength(6));
      final asked = app.server.called(path).length;

      void moves(Duration after) {
        time.elapse(after);
        app.server.emit('location.updated', {
          'memberId': 'mehmet',
          'point': {
            'at': timeToJson(clock.now()),
            'lat': 41.03,
            'lng': 28.98,
            'accuracy': 9.0,
            'motion': 'vehicle',
            'source': 'live',
            'mock': false,
          },
          'approximate': false,
          'radiusM': null,
        });
        time.elapse(const Duration(seconds: 1));
      }

      for (var i = 0; i < 20; i++) {
        moves(const Duration(seconds: 10));
      }
      // The first point may already belong to the next five minutes.
      final once = app.server.called(path).length;
      expect(once, lessThanOrEqualTo(asked + 1));
      moves(const Duration(minutes: 6));
      final calls = app.server.called(path);
      expect(calls.length, greaterThan(once));
      expect(
        calls.skip(asked).map((call) => call.query['day']).toSet(),
        {'2026-12-30'},
        reason: 'yesterday does not change any more',
      );
    },
  );
}
