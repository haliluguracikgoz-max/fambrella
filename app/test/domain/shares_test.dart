import 'package:clock/clock.dart';
import 'package:flutter/material.dart' show TimeOfDay;

import '../features/sharing/shares.dart';
import '../support/app.dart';

void main() {
  const precise = ShareMode.precise;
  const approximate = ShareMode.approximate;
  const off = ShareMode.off;
  DateTime at(int hour, [int minute = 0]) =>
      DateTime(2026, 12, 30, hour, minute);
  void atShotTime(void Function() body) =>
      withClock(Clock.fixed(shotTime), body);

  group('a share', () {
    final evening = Share(mode: precise, temporary: approximate, until: at(20));

    test('returns to the earlier setting by itself', () {
      atShotTime(() {
        expect(evening.now, approximate);
        expect(evening.ends, at(20));
        expect(evening.at(at(19, 59)), approximate);
        expect(evening.at(at(20)), precise);
      });
      withClock(Clock.fixed(at(20, 1)), () {
        expect(evening.now, precise);
        expect(evening.ends, isNull);
      });
    });

    test('is limited by whatever shows less, now or later', () {
      atShotTime(() {
        const always = Share(mode: precise);
        const never = Share(mode: off);
        final openForAnHour = Share(
          mode: off,
          temporary: precise,
          until: at(10, 41),
        );
        expect(always.isLimitedBy(evening), isTrue);
        expect(always.isLimitedBy(never), isTrue);
        // Nothing changes now, but in an hour.
        expect(always.isLimitedBy(openForAnHour), isTrue);
        // Tonight it would have been precise again.
        expect(evening.isLimitedBy(const Share(mode: approximate)), isTrue);
        expect(evening.isLimitedBy(always), isFalse);
        expect(never.isLimitedBy(openForAnHour), isFalse);
        expect(always.isLimitedBy(always), isFalse);
      });
    });

    test('is limited by a first answer, unless that is everything', () {
      atShotTime(() {
        const joined = Share(mode: off, isChosen: false);
        Share answer(ShareMode mode) => ShareChange(mode).appliedTo(joined);
        expect(joined.isLimitedBy(answer(off)), isTrue);
        expect(joined.isLimitedBy(answer(approximate)), isTrue);
        expect(joined.isLimitedBy(answer(precise)), isFalse);
        // The second time it is no answer any more.
        expect(answer(off).isLimitedBy(answer(off)), isFalse);
      });
    });

    test('has no end where nothing would be different afterwards', () {
      atShotTime(() {
        final change = ShareChange(precise, until: at(11));
        expect(change.appliedTo(const Share(mode: precise)).ends, isNull);
        expect(change.appliedTo(const Share(mode: off)).ends, at(11));
        expect(change.appliedTo(evening).ends, isNull);
      });
    });
  });

  group('an end', () {
    test('has a name when it is the next evening or morning', () {
      expect(NamedEnd.of(at(20), at(9, 41)), NamedEnd.evening);
      expect(NamedEnd.of(at(32), at(9, 41)), NamedEnd.morning);
      // The evening of tomorrow is not "tonight".
      expect(NamedEnd.of(at(44), at(9, 41)), isNull);
      expect(NamedEnd.of(at(17, 40), at(9, 41)), isNull);
      // The server sends UTC.
      expect(NamedEnd.of(at(20).toUtc(), at(9, 41)), NamedEnd.evening);
    });

    test('is offered as the one that comes next and is worth it', () {
      expect(NamedEnd.nextAt(at(3, 59)), NamedEnd.morning);
      expect(NamedEnd.nextAt(at(4)), NamedEnd.evening);
      expect(NamedEnd.nextAt(at(17, 59)), NamedEnd.evening);
      expect(NamedEnd.nextAt(at(18)), NamedEnd.morning);
    });

    test('is today, or tomorrow when that time is over', () {
      const five = TimeOfDay(hour: 17, minute: 0);
      expect(nextTime(five, at(9, 41)), at(17));
      expect(nextTime(five, at(17)), at(41));
      expect(nextTime(five, at(23)), at(41));
    });
  });

  group('switching', () {
    late ShareSwitch sharing;
    late Shares Function() shares;

    void begin(TestApp app) {
      final read = app.container.listen(sharesProvider, (_, _) {});
      shares = () => read.read().requireValue.value;
      sharing = app.read(shareSwitchProvider);
    }

    testData('off for good can be taken back with one tap', (time, app) {
      teachShares(app, mine: {'nermin': shareJson('approximate')});
      begin(app);
      time.elapse(const Duration(seconds: 1));
      sharing.set(const ShareChange(off), memberId: 'nermin');
      time.elapse(const Duration(seconds: 1));
      expect(shares()['nermin']!.isOn, isFalse);

      final back = sharing.backFor(shares()['nermin']!)!;
      sharing.set(back, memberId: 'nermin');
      time.elapse(const Duration(seconds: 1));
      expect(shares()['nermin']!.mine.now, approximate);
      expect(changesOf(app), [
        [
          'nermin',
          {'mode': 'off'},
        ],
        [
          'nermin',
          {'mode': 'approximate'},
        ],
      ]);
    });

    testData('off for an hour returns to what it was', (time, app) {
      teachShares(app);
      begin(app);
      time.elapse(const Duration(seconds: 1));
      sharing.set(ShareChange(off, until: at(10, 41)), memberId: 'nermin');
      time.elapse(const Duration(seconds: 1));
      sharing.set(sharing.backFor(shares()['nermin']!)!, memberId: 'nermin');
      time.elapse(const Duration(seconds: 1));
      expect(shares()['nermin']!.mine.now, precise);
      expect(changesOf(app).last, [
        'nermin',
        {'temp': null},
      ]);
    });

    testData('what was open only for an hour does not come back for good', (
      time,
      app,
    ) {
      teachShares(
        app,
        mine: {
          'nermin': shareJson('off', temp: 'precise', until: today(10, 41)),
          'kemal': shareJson('approximate', temp: 'precise', until: today(20)),
        },
      );
      begin(app);
      time.elapse(const Duration(seconds: 1));
      sharing
        ..set(const ShareChange(off), memberId: 'nermin')
        ..set(const ShareChange(off), memberId: 'kemal');
      time.elapse(const Duration(seconds: 1));
      expect(sharing.backFor(shares()['nermin']!), isNull);
      expect(sharing.backFor(shares()['kemal']!)?.mode, approximate);
    });

    testData('nobody guesses what somebody would see again', (time, app) {
      teachShares(app, mine: {'nermin': shareJson('off')});
      begin(app);
      time.elapse(const Duration(seconds: 1));
      expect(sharing.backFor(shares()['nermin']!), isNull);
    });

    testData('everybody off and on brings back who was on, and only those', (
      time,
      app,
    ) {
      teachShares(
        app,
        mine: {'nermin': shareJson('approximate'), 'kemal': shareJson('off')},
      );
      begin(app);
      time.elapse(const Duration(seconds: 1));
      sharing.set(const ShareChange(off));
      time.elapse(const Duration(seconds: 1));
      expect(shares().items.any((share) => share.isOn), isFalse);

      sharing.bringEverybodyBack();
      time.elapse(const Duration(seconds: 1));
      expect(
        {for (final share in shares().items) share.memberId: share.mine.now},
        {
          'mehmet': precise,
          'zeynep': precise,
          'can': precise,
          'nermin': approximate,
          'kemal': off,
        },
      );
      expect(changesOf(app).first, [
        'shares',
        {'mode': 'off'},
      ]);
      expect(changesOf(app), hasLength(5));
    });

    testData('everybody alike comes back in one step', (time, app) {
      teachShares(app);
      begin(app);
      time.elapse(const Duration(seconds: 1));
      sharing.set(const ShareChange(off));
      time.elapse(const Duration(seconds: 1));
      sharing.bringEverybodyBack();
      time.elapse(const Duration(seconds: 1));
      sharing.set(ShareChange(off, until: at(20)));
      time.elapse(const Duration(seconds: 1));
      sharing.bringEverybodyBack();
      time.elapse(const Duration(seconds: 1));
      expect(changesOf(app), [
        [
          'shares',
          {'mode': 'off'},
        ],
        [
          'shares',
          {'mode': 'precise'},
        ],
        [
          'shares',
          {
            'temp': {'mode': 'off', 'until': today(20)},
          },
        ],
        [
          'shares',
          {'temp': null},
        ],
      ]);
    });

    testData('says that there is nothing to bring back', (time, app) {
      teachShares(
        app,
        mine: {for (final id in everybody) id: shareJson('off', chosen: false)},
      );
      begin(app);
      time.elapse(const Duration(seconds: 1));
      bool? done;
      sharing.bringEverybodyBack().then((value) => done = value);
      time.elapse(const Duration(seconds: 1));
      expect(done, isFalse);
      expect(changesOf(app), isEmpty);
    });

    testData('without internet nothing changes, and somebody hears of it', (
      time,
      app,
    ) {
      teachShares(app);
      begin(app);
      time.elapse(const Duration(seconds: 1));
      app.setOnline(false);
      Object? problem;
      sharing
          .set(const ShareChange(off), memberId: 'nermin')
          .catchError((Object error) => problem = error);
      time.elapse(const Duration(seconds: 10));
      expect(problem, isA<ApiError>());
      expect(shares()['nermin']!.isOn, isTrue);

      // It was not the end of sharing, so there is nothing to remember either.
      app.setOnline(true);
      time.elapse(const Duration(seconds: 10));
      expect(changesOf(app), isEmpty);
      expect(app.settings['user.sharing.before'], isNull);
    });
  });

  test('the words name an evening, and a time otherwise', () {
    FbFormat.prepare();
    atShotTime(() {
      final tr = FbFormat(FbLanguage.tr);
      final en = FbFormat(FbLanguage.en);
      Share until(DateTime end, {ShareMode mode = approximate}) =>
          Share(mode: precise, temporary: mode, until: end);
      expect(tr.share(const Share(mode: precise)), 'Tam konum');
      expect(tr.share(until(at(20))), 'Yaklaşık, akşama kadar');
      expect(tr.share(until(at(32))), 'Yaklaşık, sabaha kadar');
      expect(tr.share(until(at(17, 40), mode: off)), 'Kapalı, bitiş 17:40');
      expect(en.share(until(at(20))), 'Approximate, until tonight');
      expect(en.share(until(at(17, 40), mode: off)), 'Off, until 17:40');
      expect(tr.seenBy(0), 'Seni kimse görmüyor');
      expect(tr.seenBy(1), 'Seni 1 kişi görüyor');
      expect(en.seenBy(1), '1 person sees you');
      expect(en.seenBy(4), '4 people see you');
    });
  });
}
