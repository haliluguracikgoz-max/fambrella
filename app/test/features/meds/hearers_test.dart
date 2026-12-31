import 'package:fambrella/domain/meds/meds.dart';

import '../../support/app.dart';
import 'meds_samples.dart';

/// Who hears when a dose is missed, as the pages say it. The server decides, its side of
/// the same stories stands in `server/src/modules/meds/off.test.ts`.
void main() {
  final off = {'presence': presenceJson('paused', off: true)};

  /// Ayşe, her husband Mehmet, her mother Nermin and her daughter Zeynep. Ayşe is the owner.
  void family(
    TestApp app, {
    String me = 'ayse',
    List<String> who = const ['ayse', 'mehmet', 'nermin', 'zeynep'],
    Map<String, Json> change = const {},
  }) {
    app.server.answer(
      'GET $familyPath',
      familyJson(me: me, who: who, change: change),
    );
    MedsServer(app, [antibiotic(), bloodPressure()]);
  }

  Finder says(TestApp app, String who, {List<String> people = const []}) =>
      find.text(
        app.l10n.medsHearers(
          who: who,
          names: switch (people) {
            [] => '',
            [final one] => one,
            [final a, final b, ...] => app.l10n.coreTwoNames(a: a, b: b),
          },
        ),
      );

  group('on the page of a medicine', () {
    testApp('stands the close contact, and a tap leads to the choice', (
      tester,
      app,
    ) async {
      family(app);
      await app.open(tester, path: '/meds/antibiotic/edit');
      await tester.settle();
      expect(says(app, 'one', people: ['Mehmet']), findsOneWidget);
      expect(find.byIcon(FbIcons.warningCircle), findsNothing);
      await tester.ensureVisible(says(app, 'one', people: ['Mehmet']));
      await tester.tap(says(app, 'one', people: ['Mehmet']));
      await tester.settle();
      expect(find.byType(FbSheet), findsOneWidget);
    });

    testApp('of somebody else the reader is one of them', (tester, app) async {
      family(
        app,
        change: {
          'nermin': {
            'closeContactIds': ['mehmet', 'ayse'],
          },
        },
      );
      await app.open(tester, path: '/meds/pressure/edit');
      await tester.settle();
      expect(
        says(app, 'both', people: [app.l10n.medsYou, 'Mehmet']),
        findsOneWidget,
      );
    });

    testApp('whoever looks after it, when Fambrella is off for the contact', (
      tester,
      app,
    ) async {
      family(
        app,
        change: {
          'nermin': {
            'closeContactIds': ['mehmet'],
          },
          'mehmet': off,
        },
      );
      await app.open(tester, path: '/meds/pressure/edit');
      await tester.settle();
      expect(says(app, 'you'), findsOneWidget);
      expect(
        find.text(app.l10n.safetyFirstOff(n: 1, names: 'Mehmet')),
        findsOneWidget,
      );
      expect(find.byIcon(FbIcons.warningCircle), findsOneWidget);
    });

    testApp('that the others hear nothing of the medicine, when only they are '
        'left', (tester, app) async {
      family(
        app,
        change: {
          'mehmet': {'role': 'adult', ...off},
          'zeynep': {'role': 'adult'},
        },
      );
      await app.open(tester, path: '/meds/antibiotic/edit');
      await tester.settle();
      expect(says(app, 'family'), findsOneWidget);
      expect(
        find.text(app.l10n.safetyFirstOff(n: 1, names: 'Mehmet')),
        findsOneWidget,
      );
    });

    testApp('not whoever stands in for an alarm, because nobody chose them', (
      tester,
      app,
    ) async {
      family(
        app,
        me: 'nermin',
        change: {
          'ayse': off,
          'mehmet': {'role': 'adult'},
          'nermin': {
            'closeContactIds': ['ayse'],
            'alarmContactIds': ['mehmet'],
          },
        },
      );
      await app.open(tester, path: '/meds/pressure/edit');
      await tester.settle();
      expect(says(app, 'one', people: ['Mehmet']), findsNothing);
      expect(says(app, 'family'), findsOneWidget);
      expect(
        find.text(app.l10n.safetyFirstOff(n: 1, names: 'Ayşe')),
        findsOneWidget,
      );
    });

    testApp('that nobody comes, when Fambrella is off for everybody', (
      tester,
      app,
    ) async {
      family(app, change: {'mehmet': off, 'nermin': off, 'zeynep': off});
      await app.open(tester, path: '/meds/antibiotic/edit');
      await tester.settle();
      final nobody = says(app, 'nobody');
      expect(nobody, findsOneWidget);
      expect(
        find.text(app.l10n.safetyAllOff(n: 1, names: 'Mehmet')),
        findsOneWidget,
      );
      // There is nobody to choose instead.
      await tester.ensureVisible(nobody);
      await tester.tap(nobody, warnIfMissed: false);
      await tester.settle();
      expect(find.byType(FbSheet), findsNothing);
    });

    testApp('somebody alone is asked to invite', (tester, app) async {
      family(app, who: ['ayse']);
      await app.open(tester, path: '/meds/antibiotic/edit');
      await tester.settle();
      expect(says(app, 'nobody'), findsOneWidget);
      expect(find.byIcon(FbIcons.warningCircle), findsNothing);
      await tester.ensureVisible(find.text(app.l10n.safetyAlone));
      await tester.tap(find.text(app.l10n.safetyAlone));
      await tester.settle();
      expect(app.path, Links.inviteSomebody);
    });
  });

  group('on the list of my medicines', () {
    testApp('it stands only when nobody comes who may know', (
      tester,
      app,
    ) async {
      family(app);
      await app.open(tester, path: '/meds');
      await tester.settle();
      expect(says(app, 'one', people: ['Mehmet']), findsNothing);
    });

    testApp('and then it cannot be missed', (tester, app) async {
      family(app, change: {'mehmet': off, 'nermin': off, 'zeynep': off});
      await app.open(tester, path: '/meds');
      await tester.settle();
      expect(says(app, 'nobody'), findsOneWidget);
    });
  });

  group('Fambrella is off on the phone of Nermin', () {
    void nerminOff(TestApp app) {
      app.server.answer('GET $familyPath', familyJson(change: {'nermin': off}));
      MedsServer(
        app,
        [antibiotic(), bloodPressure()],
        went: const {
          'pressure': {'0 09:00': 'missed'},
        },
      );
    }

    testApp('nobody says that she forgot it, only that nothing reminds her', (
      tester,
      app,
    ) async {
      nerminOff(app);
      await app.open(tester, path: '/meds/of/nermin');
      await tester.settle();
      expect(find.text(app.l10n.medsStopped), findsOneWidget);
      expect(find.text(app.l10n.coreAppOff), findsOneWidget);
      expect(find.text(app.l10n.medsOtherMissed(time: '09:00')), findsNothing);
      expect(find.text(app.l10n.medsRowMissed(time: '09:00')), findsNothing);
    });

    testApp('the line about her and the page of the medicine say it too', (
      tester,
      app,
    ) async {
      nerminOff(app);
      await app.open(tester, path: '/meds');
      await tester.settle();
      expect(find.text(app.l10n.medsStopped), findsOneWidget);
      // Her face is as pale here as everywhere else.
      final face = tester.widget<FbAvatar>(
        find.descendant(
          of: find.widgetWithText(FbRow, 'Nermin'),
          matching: find.byType(FbAvatar),
        ),
      );
      expect(face.state, FbPersonState.paused);
      await tester.tap(find.text('Nermin'));
      await tester.settle();
      await tester.tap(find.text('Tansiyon ilacı'));
      await tester.settle();
      expect(app.path, '/meds/pressure/edit');
      expect(find.byType(AppOffRow), findsOneWidget);
      expect(says(app, 'you'), findsNothing);
    });
  });

  test(
    'whoever lives only with an elder hears it from them, or from nobody',
    () {
      Hearers ayse({bool isOff = false}) {
        final people = FamilyState.fromJson(
          familyJson(
            who: ['ayse', 'nermin', 'can'],
            change: {
              'ayse': {
                'closeContactIds': ['nermin'],
              },
              if (isOff) ...{'nermin': off, 'can': off},
            },
          ),
        );
        return Hearers(people, people.me);
      }

      expect(ayse().people.map((person) => person.id), ['nermin']);
      expect(ayse().isLost, isFalse);
      expect(ayse(isOff: true).missing.map((person) => person.id), ['nermin']);
      expect(ayse(isOff: true).isNobody, isTrue);
    },
  );

  test('the close contact whose app is on is enough', () {
    final people = FamilyState.fromJson(
      familyJson(
        change: {
          'nermin': {
            'closeContactIds': ['mehmet', 'zeynep'],
          },
          'mehmet': off,
        },
      ),
    );
    final hearers = Hearers(people, people.member('nermin')!);
    expect(hearers.people.map((person) => person.id), ['zeynep']);
    expect(hearers.missing, isEmpty);
    expect(hearers.isLost, isFalse);
  });
}
