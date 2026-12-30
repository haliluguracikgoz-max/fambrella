import 'dart:async';

import 'package:fambrella/features/calendar/ui/month_view.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'calendar_samples.dart';

void main() {
  const events = '$familyPath/events';

  Future<void> open(WidgetTester tester, TestApp app, String path) async {
    await app.open(tester, path: path);
    await tester.settle();
  }

  Future<void> tap(WidgetTester tester, Finder finder) async {
    // Away from the edges, where the bar or a button may lie above it.
    await Scrollable.ensureVisible(tester.element(finder), alignment: 0.5);
    await tester.pump();
    await tester.tap(finder);
    await tester.settle();
  }

  /// A day of the month above. Of two with the same number the first.
  Finder day(int number) => find
      .descendant(of: find.byType(MonthView), matching: find.text('$number'))
      .first;

  Finder field(String hint) =>
      find.ancestor(of: find.text(hint), matching: find.byType(TextField));
  final title = find.byType(TextField).first;

  /// Leaves the page like the button of the phone.
  Future<void> goBack(WidgetTester tester) async {
    await tester.binding.handlePopRoute();
    await tester.settle();
  }

  List<Object?> sent(TestApp app, String call) => [
    for (final request in app.server.called(call)) request.body,
  ];

  group('the month', () {
    testApp('shows today, and the days that come', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar');
      expect(find.text('Aralık 2026'), findsOneWidget);
      expect(find.text('30 Aralık Çarşamba'), findsOneWidget);
      expect(find.text('Diş teli kontrolü'), findsOneWidget);
      expect(find.text('31 Aralık Perşembe'), findsOneWidget);
      expect(find.text('2 Ocak Cumartesi'), findsOneWidget);
      // What is over is not among them.
      expect(find.text('Araba muayenesi'), findsNothing);

      await tap(tester, day(22));
      expect(find.text('22 Aralık Salı'), findsOneWidget);
      expect(find.text('Araba muayenesi'), findsOneWidget);

      await tap(tester, day(20));
      expect(find.text('20 Aralık Pazar'), findsOneWidget);
      expect(find.text(app.l10n.calendarNothing), findsOneWidget);
      expect(find.text('Araba muayenesi'), findsOneWidget);
    });

    testApp('says how much there is on a day', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar');
      expect(
        find.bySemanticsLabel('31 Aralık Perşembe, 2 randevu'),
        findsOneWidget,
      );
      expect(find.bySemanticsLabel('29 Aralık Salı'), findsOneWidget);
    });

    testApp('can be turned, and leads back to today', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar');
      expect(find.text('Bugün'), findsNothing);

      await tap(tester, find.bySemanticsLabel(app.l10n.coreNextMonth));
      expect(find.text('Ocak 2027'), findsOneWidget);
      // No day is chosen, so the month is told from its beginning.
      expect(find.text('2 Ocak Cumartesi'), findsOneWidget);
      expect(find.text('6 Ocak Çarşamba'), findsOneWidget);

      await tester.fling(find.byType(MonthView), const Offset(-200, 0), 800);
      await tester.settle();
      expect(find.text('Şubat 2027'), findsOneWidget);
      expect(find.text(app.l10n.calendarNothingMonth), findsOneWidget);
      await tester.fling(find.byType(MonthView), const Offset(200, 0), 800);
      await tester.settle();
      expect(find.text('Ocak 2027'), findsOneWidget);

      await tap(tester, find.text('Bugün'));
      expect(find.text('Aralık 2026'), findsOneWidget);
      expect(find.text('30 Aralık Çarşamba'), findsOneWidget);
      expect(find.text('Bugün'), findsNothing);
    });

    testApp('is turned the other way in Arabic', look: Look.ar, (
      tester,
      app,
    ) async {
      teachCalendar(app);
      await open(tester, app, '/calendar');
      await tester.fling(find.byType(MonthView), const Offset(200, 0), 800);
      await tester.settle();
      expect(app.server.called('GET $events').last.query['from'], '2027-01-01');
    });

    testApp('shows what lasts for several days on each of them', (
      tester,
      app,
    ) async {
      teachCalendar(
        app,
        times: [eventJson('snow', 'Uludağ', inDays: -1, days: 4)],
      );
      await open(tester, app, '/calendar');
      expect(find.text('Uludağ'), findsOneWidget);
      expect(find.text('29 Ara – 1 Oca'), findsOneWidget);
      await tap(tester, day(31));
      expect(find.text('Uludağ'), findsOneWidget);
      await tap(tester, day(28));
      // Also below another day, where it begins.
      expect(find.text('Uludağ'), findsOneWidget);
      expect(find.text('29 Aralık Salı'), findsOneWidget);
    });

    testApp('has one letter for each weekday when the text is very large', (
      tester,
      app,
    ) async {
      teachCalendar(app, times: []);
      await open(tester, app, '/calendar');
      expect(find.text('Cum'), findsOneWidget);
      expect(find.text('Cmt'), findsOneWidget);

      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.settle();
      expect(find.text('Cum'), findsNothing);
      expect(find.text('Paz'), findsNothing);
      // Pazartesi, Perşembe, Pazar and Cuma, Cumartesi.
      expect(find.text('P'), findsNWidgets(3));
      expect(find.text('C'), findsNWidgets(2));
    });

    testApp('opens on the day of a link', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar/2027-01-06');
      expect(find.text('Ocak 2027'), findsOneWidget);
      expect(find.text('Diş kontrolü'), findsOneWidget);
      expect(find.text('Basketbol maçı'), findsNothing);
    });
  });

  group('adding', () {
    testApp('takes a title, and nothing else', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar');
      await tap(tester, day(31));
      await tap(tester, find.bySemanticsLabel(app.l10n.calendarNew));
      expect(find.text('Yarın'), findsOneWidget);
      expect(find.text('10:00'), findsOneWidget);
      expect(find.text('1 saat'), findsOneWidget);
      expect(find.text('1 gün önce ve 1 saat önce'), findsOneWidget);

      final add = find.widgetWithText(FbButton, app.l10n.calendarAdd);
      expect(tester.widget<FbButton>(add).onPressed, isNull);
      await tester.enterText(title, 'Pasta al');
      await tester.pump();
      await tap(tester, add);

      expect(app.path, '/calendar');
      expect(find.text('Pasta al'), findsOneWidget);
      expect(sent(app, 'POST $events'), [
        allOf(
          containsPair('title', 'Pasta al'),
          containsPair('startsAt', timeToJson(DateTime(2026, 12, 31, 10))),
          containsPair('endsAt', timeToJson(DateTime(2026, 12, 31, 11))),
          containsPair('memberIds', ['ayse']),
          contains('id'),
        ),
      ]);
    });

    testApp('from Bugün says that it is done', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, Links.today);
      unawaited(app.router.push('/calendar/new'));
      await tester.settle();
      await tester.enterText(title, 'Dişçi');
      await tester.pump();
      await tap(tester, find.text(app.l10n.calendarAdd));
      expect(app.path, Links.today);
      expect(find.text(app.l10n.calendarAdded), findsOneWidget);
      expect(find.text('Dişçi'), findsOneWidget);
      await tester.pump(const Duration(seconds: 10));
    });

    testApp('shows the day it was put on', (tester, app) async {
      teachCalendar(app, times: []);
      await open(tester, app, '/calendar');
      await tap(tester, find.bySemanticsLabel(app.l10n.calendarNew));
      await tester.enterText(title, 'Tatil');
      await tester.pump();
      await tap(tester, find.text('Bugün'));
      await tap(tester, find.bySemanticsLabel(app.l10n.coreNextMonth));
      await tap(tester, find.text('16'));
      await tap(tester, find.text(app.l10n.coreDone));
      expect(find.text('16 Ocak Cumartesi'), findsOneWidget);

      await tap(tester, find.text('1 saat'));
      await tap(tester, find.text(app.l10n.calendarAllDay));
      expect(find.text(app.l10n.calendarAllDay), findsOneWidget);
      expect(find.text('10:00'), findsNothing);

      await tap(tester, find.text(app.l10n.calendarAdd));
      expect(find.text('Ocak 2027'), findsOneWidget);
      expect(find.text('16 Ocak Cumartesi'), findsOneWidget);
      expect(find.text('Tatil'), findsOneWidget);
      expect(sent(app, 'POST $events'), [
        allOf(
          containsPair('startsAt', '2027-01-16'),
          containsPair('remindMin', [1440, 0]),
        ),
      ]);
    });

    testApp('says who, where, how often and when it rings', (
      tester,
      app,
    ) async {
      teachCalendar(app, times: []);
      await open(tester, app, '/calendar/new');
      await tester.enterText(title, 'Yoga');
      await tester.enterText(field(app.l10n.calendarPlace), 'Moda');
      await tester.enterText(field(app.l10n.calendarNote), 'Matını getir');
      await tap(tester, find.bySemanticsLabel('Mehmet'));
      await tap(tester, find.bySemanticsLabel('Ayşe (sen)'));

      await tap(tester, find.text('1 gün önce ve 1 saat önce'));
      await tap(tester, find.text('1 gün önce'));
      await tap(tester, find.text('30 dakika önce'));
      await tap(tester, find.text(app.l10n.coreDone));
      expect(find.text('1 saat önce ve 30 dakika önce'), findsOneWidget);

      await tap(tester, find.text(app.l10n.calendarRepeat));
      await tap(tester, find.text(app.l10n.calendarWeekly));
      await tap(tester, find.text(app.l10n.coreDone));
      expect(find.text('Her hafta'), findsOneWidget);

      await tap(tester, find.text(app.l10n.calendarAdd));
      expect(sent(app, 'POST $events'), [
        allOf(
          containsPair('place', 'Moda'),
          containsPair('notes', 'Matını getir'),
          containsPair('memberIds', ['mehmet']),
          containsPair('remindMin', [60, 30]),
          containsPair('repeat', {'every': 'week', 'until': null}),
        ),
      ]);
      await tester.pump(const Duration(seconds: 10));
    });

    testApp('a birthday knows whose it is', (tester, app) async {
      teachCalendar(app, times: []);
      await open(tester, app, '/calendar/new');
      await tester.enterText(title, "Can'ın doğum günü");
      await tester.pump();
      expect(find.text(app.l10n.calendarWhoseBirthday), findsOneWidget);
      expect(find.text(app.l10n.calendarAllDay), findsOneWidget);
      expect(find.text('Her yıl'), findsOneWidget);
      expect(find.text('1 gün önce ve aynı gün'), findsOneWidget);
      await tap(tester, find.text(app.l10n.calendarAdd));
      expect(sent(app, 'POST $events'), [
        allOf(
          containsPair('kind', 'birthday'),
          containsPair('memberIds', ['can']),
        ),
      ]);
      await tester.pump(const Duration(seconds: 10));
    });

    testApp('the appointment of an elder also reaches who is close', (
      tester,
      app,
    ) async {
      teachCalendar(app, times: []);
      await open(tester, app, '/calendar/new');
      await tester.enterText(title, 'Kan tahlili');
      await tap(tester, find.bySemanticsLabel('Nermin'));
      final reminders = find.text('1 gün önce ve 1 saat önce');
      await tap(tester, reminders);
      // Ayşe is there herself, so nobody has to tell her.
      expect(find.text(app.l10n.calendarTellClose), findsNothing);
      await tap(tester, find.text(app.l10n.coreDone));

      await tap(tester, find.bySemanticsLabel('Ayşe (sen)'));
      await tap(tester, reminders);
      await tap(tester, find.text(app.l10n.calendarTellClose));
      await tap(tester, find.text(app.l10n.coreDone));
      expect(find.text(app.l10n.calendarCloseKnow), findsOneWidget);
      await tap(tester, find.text(app.l10n.calendarAdd));
      expect(sent(app, 'POST $events'), [containsPair('tellClose', true)]);
      await tester.pump(const Duration(seconds: 10));
    });
  });

  group('somebody whose Fambrella is off', () {
    testApp('takes part, but is not reminded', (tester, app) async {
      app.server.answer('GET $familyPath', familyWithAppOff(['nermin']));
      teachCalendar(app, times: []);
      final note = find.text('Nermin hatırlatma alamaz');
      await open(tester, app, '/calendar/new');
      await tester.enterText(title, 'Göz doktoru');
      await tester.pump();
      expect(note, findsNothing);

      await tap(tester, find.bySemanticsLabel('Nermin'));
      expect(note, findsOneWidget);
      expect(find.text(app.l10n.coreAppOff), findsOneWidget);
      expect(
        find.bySemanticsLabel(app.l10n.checkinsCallPerson(name: 'Nermin')),
        findsOneWidget,
      );
      await tap(tester, find.text(app.l10n.calendarAdd));
      expect(sent(app, 'POST $events'), [
        containsPair('memberIds', ['ayse', 'nermin']),
      ]);
      await tester.pump(const Duration(seconds: 10));
    });

    testApp('is not mentioned where nobody would remind them', (
      tester,
      app,
    ) async {
      app.server.answer('GET $familyPath', familyWithAppOff(['nermin']));
      teachCalendar(app);
      // Over since the eighth.
      await open(tester, app, '/calendar/eyes_2026-12-08');
      expect(find.bySemanticsLabel('Nermin'), findsOneWidget);
      expect(find.text(app.l10n.coreAppOff), findsNothing);

      await open(tester, app, '/calendar/new');
      await tester.enterText(title, "Nermin'in doğum günü");
      await tester.pump();
      expect(find.text(app.l10n.calendarWhoseBirthday), findsOneWidget);
      expect(find.text(app.l10n.coreAppOff), findsNothing);
    });

    testApp('is one of many in a single sentence', (tester, app) async {
      app.server.answer(
        'GET $familyPath',
        familyWithAppOff(['zeynep', 'can', 'nermin', 'kemal']),
      );
      teachCalendar(app);
      await open(tester, app, '/calendar/dinner_2026-12-31');
      expect(
        find.text(
          'Zeynep, Can ve 2 kişi daha hatırlatma alamaz: Fambrella '
          'telefonlarında kapalı.',
        ),
        findsOneWidget,
      );
      expect(find.text(app.l10n.coreAppOff), findsNothing);
    });

    testApp('is not among those who are told about an elder', (
      tester,
      app,
    ) async {
      final family = familyWithAppOff(['mehmet']);
      final members = (family['members']! as List).cast<Json>();
      members.firstWhere((one) => one['id'] == 'kemal')['closeContactIds'] = [
        'mehmet',
        'zeynep',
      ];
      app.server.answer('GET $familyPath', family);
      teachCalendar(app);
      await open(tester, app, '/calendar/blood_2026-12-31');
      expect(find.text(app.l10n.calendarCloseKnow), findsOneWidget);
      await tap(tester, find.text('1 gün önce ve 1 saat önce'));
      expect(find.text('Zeynep'), findsOneWidget);
      expect(find.textContaining('Mehmet'), findsNothing);
    });
  });

  group('changing', () {
    testApp('sends only what is new', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar/2027-01-06');
      await tap(tester, find.text('Diş kontrolü'));
      expect(find.text(app.l10n.coreSave), findsNothing);
      await tester.enterText(find.widgetWithText(TextField, 'Bahariye'), '');
      await tester.pump();
      await tap(tester, find.text(app.l10n.coreSave));

      expect(app.path, '/calendar/2027-01-06');
      expect(sent(app, 'PATCH $events/dentist'), [
        {'id': isA<String>(), 'place': null},
      ]);
      final request = app.server.called('PATCH $events/dentist').single;
      expect(request.query, {'scope': 'all', 'occurrence': '2027-01-06'});
    });

    testApp('one of many asks which ones', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar/basketball_2026-12-19');
      await tester.enterText(title, 'Hazırlık maçı');
      await tester.pump();
      await tap(tester, find.text(app.l10n.coreSave));
      expect(find.text(app.l10n.calendarWhichChange), findsOneWidget);
      await tap(tester, find.text(app.l10n.calendarOnlyThis));
      expect(app.server.called('PATCH $events/basketball').single.query, {
        'scope': 'one',
        'occurrence': '2026-12-19',
      });
    });

    testApp('a rhythm belongs to more than one', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar/basketball_2026-12-19');
      await tap(tester, find.byIcon(FbIcons.repeat));
      await tap(tester, find.text(app.l10n.calendarMonthly));
      await tap(tester, find.text(app.l10n.coreDone));
      await tap(tester, find.text(app.l10n.coreSave));
      expect(find.text(app.l10n.calendarOnlyThis), findsNothing);
      await tap(tester, find.text(app.l10n.calendarFollowing));
      expect(sent(app, 'PATCH $events/basketball'), [
        {
          'id': isA<String>(),
          'repeat': {'every': 'month', 'until': '2026-12-26'},
        },
      ]);
    });

    testApp('is not lost by going back', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar');
      await tap(tester, find.bySemanticsLabel(app.l10n.calendarNew));
      await goBack(tester);
      expect(app.path, '/calendar');

      await tap(tester, find.bySemanticsLabel(app.l10n.calendarNew));
      await tester.enterText(title, 'Dişçi');
      await tester.pump();
      await goBack(tester);
      expect(find.text(app.l10n.calendarLeaveTitle), findsOneWidget);
      await tap(tester, find.text(app.l10n.coreCancel));
      expect(app.path, '/calendar/new');
      expect(find.text('Dişçi'), findsOneWidget);

      await goBack(tester);
      await tap(tester, find.text(app.l10n.calendarLeave));
      expect(app.path, '/calendar');
      expect(app.server.called('POST $events'), isEmpty);
    });

    testApp('by somebody else is seen at once', (tester, app) async {
      final calendar = teachCalendar(app);
      await open(tester, app, '/calendar/dentist_2027-01-06');
      void call(String name) => calendar.change((times) {
        times.firstWhere((time) => time['id'] == 'dentist')['title'] = name;
      });
      call('Diş teli');
      await tester.settle();
      expect(find.text('Diş teli'), findsOneWidget);

      // What this person writes right now stays.
      await tester.enterText(title, 'Diş teli, son kontrol');
      call('Dişçi');
      await tester.settle();
      expect(find.text('Diş teli, son kontrol'), findsOneWidget);
    });
  });

  group('deleting', () {
    testApp('asks first', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar/2027-01-06');
      await tap(tester, find.text('Diş kontrolü'));
      await tap(tester, find.bySemanticsLabel(app.l10n.coreDelete));
      await tap(tester, find.text(app.l10n.coreCancel));
      expect(app.server.called('DELETE $events/dentist'), isEmpty);

      await tap(tester, find.bySemanticsLabel(app.l10n.coreDelete));
      await tester.tap(find.widgetWithText(FbButton, app.l10n.coreDelete));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      // The page keeps its face on its way out.
      expect(find.byType(TextField), findsWidgets);
      await tester.settle();
      expect(app.path, '/calendar/2027-01-06');
      expect(find.text('Diş kontrolü'), findsNothing);
      expect(app.server.called('DELETE $events/dentist'), hasLength(1));
    });

    testApp('one of many asks which ones', (tester, app) async {
      final calendar = teachCalendar(app);
      await open(tester, app, '/calendar/2026-12-19');
      await tap(tester, find.text('Basketbol antrenmanı').first);
      await tap(tester, find.bySemanticsLabel(app.l10n.coreDelete));
      await tap(tester, find.text(app.l10n.calendarFollowing));
      expect(app.path, '/calendar/2026-12-19');
      expect(find.text('Basketbol antrenmanı'), findsNothing);
      expect(
        calendar.times.where((time) => time['id'] == 'basketball'),
        hasLength(2),
      );
    });
  });

  group('who may do what', () {
    testApp('whoever has nothing to do with it only reads', me: 'zeynep', (
      tester,
      app,
    ) async {
      teachCalendar(app);
      await open(tester, app, '/calendar/dentist_2027-01-06');
      expect(find.text('Diş kontrolü'), findsOneWidget);
      expect(find.text('6 Ocak Çarşamba, 15:30–16:30'), findsOneWidget);
      expect(find.text('Bahariye'), findsOneWidget);
      expect(find.bySemanticsLabel('Can'), findsOneWidget);
      expect(find.bySemanticsLabel('Mehmet'), findsNothing);
      expect(find.byType(TextField), findsNothing);
      expect(find.byType(FbChip), findsNothing);
      expect(find.bySemanticsLabel(app.l10n.coreDelete), findsNothing);
      // A face with one letter says little, and leads to who that is.
      await tap(tester, find.bySemanticsLabel('Can'));
      expect(app.path, Links.person('can'));
      await goBack(tester);
      expect(app.path, '/calendar/dentist_2027-01-06');
      await goBack(tester);
      expect(app.path, isNot(contains('dentist')));
    });

    testApp('a night that ends on the next day says both', me: 'zeynep', (
      tester,
      app,
    ) async {
      teachCalendar(
        app,
        times: [
          eventJson(
            'night',
            'Gece nöbeti',
            inDays: 1,
            hour: 22,
            minutes: 480,
            who: ['mehmet'],
            by: 'mehmet',
          ),
        ],
      );
      await open(tester, app, '/calendar/2027-01-01');
      expect(find.text('Gece nöbeti'), findsOneWidget);
      await tap(tester, find.text('Gece nöbeti'));
      expect(find.text('Yarın 22:00 – 1 Oca 06:00'), findsOneWidget);
    });

    testApp('from another time zone is on the day it has here', (
      tester,
      app,
    ) async {
      final calendar = teachCalendar(
        app,
        times: [
          {
            // Eight in the evening of the third in New York.
            ...eventJson('call', 'Görüntülü arama', inDays: 5, hour: 4),
            'timezone': 'America/New_York',
            'occurrence': '2027-01-03',
            'repeat': {'every': 'week', 'until': null},
          },
        ],
      );
      await open(tester, app, '/calendar/2027-01-04');
      expect(find.text('04:00'), findsOneWidget);
      await tap(tester, find.text('Görüntülü arama'));
      expect(find.text('4 Ocak Pazartesi'), findsOneWidget);
      await tester.enterText(title, 'Babaannemle arama');
      await tester.pump();
      await tap(tester, find.text('Kaydet'));
      await tap(tester, find.text('Yalnızca bu'));
      // There it is still the one of the third.
      final [change] = app.server.called('PATCH $events/call');
      expect(change.query, containsPair('occurrence', '2027-01-03'));
      expect(calendar.times.single['title'], 'Babaannemle arama');
      expect(find.text('04:00'), findsOneWidget);
    });

    testApp('whoever takes part may change it', me: 'can', (tester, app) async {
      teachCalendar(app);
      await open(tester, app, '/calendar/dentist_2027-01-06');
      expect(find.byType(TextField), findsNWidgets(3));
      expect(find.bySemanticsLabel(app.l10n.coreDelete), findsOneWidget);
    });
  });

  group('without internet', () {
    testApp('an appointment waits until there is some', (tester, app) async {
      final calendar = teachCalendar(app, times: []);
      await open(tester, app, '/calendar');
      app.setOnline(false);
      await tap(tester, find.bySemanticsLabel(app.l10n.calendarNew));
      await tester.enterText(title, 'Yoga');
      await tester.pump();
      await tap(tester, find.byIcon(FbIcons.repeat));
      await tap(tester, find.text(app.l10n.calendarWeekly));
      await tap(tester, find.text(app.l10n.coreDone));
      await tap(tester, find.text(app.l10n.calendarAdd));
      // Today, and the weeks after it.
      expect(find.text('Yoga'), findsWidgets);
      expect(find.text('6 Ocak Çarşamba'), findsOneWidget);
      expect(calendar.times, isEmpty);

      // It can already be opened and changed.
      await tap(tester, find.text('Yoga').first);
      await tester.enterText(title, 'Pilates');
      await tester.pump();
      await tap(tester, find.text(app.l10n.coreSave));
      await tap(tester, find.text(app.l10n.calendarAll));
      expect(find.text('Pilates'), findsWidgets);
      expect(find.text('Yoga'), findsNothing);

      app.setOnline(true);
      await tester.pump(const Duration(seconds: 2));
      await tester.settle();
      expect(calendar.times.single['title'], 'Pilates');
    });

    testApp('what cannot be done any more says so', (tester, app) async {
      final calendar = teachCalendar(app);
      await open(tester, app, '/calendar/2027-01-06');
      await tap(tester, find.text('Diş kontrolü'));
      calendar.times.removeWhere((time) => time['id'] == 'dentist');
      app.server.on(
        'PATCH $events/dentist',
        (_) => throw const FakeError(
          404,
          'not_found',
          message: 'Bu randevu silinmiş.',
        ),
      );
      await tester.enterText(title, 'Dişçi');
      await tester.pump();
      await tap(tester, find.text(app.l10n.coreSave));
      expect(find.text('Bu randevu silinmiş.'), findsOneWidget);
      expect(find.text('Dişçi'), findsNothing);
      await tester.pump(const Duration(seconds: 10));
    });
  });

  group('Bugün', () {
    testApp('shows what the family has today', (tester, app) async {
      teachCalendar(
        app,
        times: [
          eventJson('a', 'Diş teli kontrolü', hour: 16, who: ['can']),
          eventJson('b', 'Kan tahlili', hour: 8, who: ['kemal']),
          eventJson('c', 'Can’ın doğum günü', kind: 'birthday', who: ['can']),
          eventJson('d', 'Yarınki', inDays: 1, hour: 16),
        ],
      );
      await open(tester, app, Links.today);
      expect(find.text('Diş teli kontrolü'), findsOneWidget);
      expect(find.text('16:00'), findsOneWidget);
      expect(find.byIcon(FbIcons.cake), findsOneWidget);
      expect(find.text('Yarınki'), findsNothing);

      await tap(tester, find.text('Diş teli kontrolü'));
      expect(app.path, '/calendar/a_2026-12-30');
    });

    testApp('a birthday begins with the face, as in the calendar', (
      tester,
      app,
    ) async {
      teachCalendar(
        app,
        times: [
          eventJson('one', 'Can’ın günü', kind: 'birthday', who: ['can']),
          eventJson('two', 'İkizler', kind: 'birthday', who: ['can', 'elif']),
        ],
      );
      List<Type> frontToEnd(String title) {
        final row = find.ancestor(
          of: find.text(title),
          matching: find.byType(FbTimeRow),
        );
        Finder inRow(Finder finder) =>
            find.descendant(of: row, matching: finder, matchRoot: true);
        final cake = tester.getCenter(inRow(find.byIcon(FbIcons.cake))).dx;
        final faces = tester.getCenter(inRow(find.byType(FbAvatar)).first).dx;
        return faces < cake ? [FbAvatar, Icon] : [Icon, FbAvatar];
      }

      await open(tester, app, Links.today);
      expect(frontToEnd('Can’ın günü'), [FbAvatar, Icon]);
      expect(frontToEnd('İkizler'), [Icon, FbAvatar]);

      unawaited(app.router.push('/calendar'));
      await tester.settle();
      expect(frontToEnd('Can’ın günü'), [FbAvatar, Icon]);
      expect(frontToEnd('İkizler'), [Icon, FbAvatar]);
    });
  });

  testApp('of twelve people those who take part come first', (
    tester,
    app,
  ) async {
    final family = familyJson(who: [...everybody, 'elif']);
    (family['members']! as List).add(<String, dynamic>{
      ...memberJson('elif'),
      'id': 'hasan',
      'displayName': 'Hasan',
    });
    app.server.answer('GET $familyPath', family);
    teachCalendar(
      app,
      times: [
        eventJson('walk', 'Yürüyüş', hour: 17, who: ['ayse', 'hasan']),
      ],
    );
    await open(tester, app, '/calendar/walk');
    double left(String name) =>
        tester.getTopLeft(find.bySemanticsLabel(name)).dx;
    expect(left('Hasan'), lessThan(left('Mehmet')));
    expect(left('Ayşe (sen)'), lessThan(left('Mehmet')));

    // Nobody moves while one is choosing.
    final before = left('Mehmet');
    await tap(tester, find.bySemanticsLabel('Hasan'));
    expect(left('Mehmet'), before);
    await tester.drag(find.byType(PeoplePicker), const Offset(-200, 0));
    await tester.settle();
    await tap(tester, find.bySemanticsLabel('Elif'));
    await tap(tester, find.text(app.l10n.coreSave));
    expect(sent(app, 'PATCH $events/walk'), [
      containsPair('memberIds', ['ayse', 'elif']),
    ]);
  });
}
