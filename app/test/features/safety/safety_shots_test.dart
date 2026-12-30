import '../../support/app.dart';
import '../../support/safety.dart';

const _person = '/member/kemal/safety';

/// "Güvenlik" of a person and of oneself, as in `docs/SCREENS.md`, "f-safety".
void main() {
  shotGroup('safety');

  const few = [Look.tr, Look.trDark, Look.deLarge, Look.ar];

  void shot(
    String name,
    String path, {
    List<Look> looks = few,
    Json? settings,
    Json? family,
    int contacts = 0,
    List<String Function(L10n l10n)> tap = const [],
  }) => shotScreen(
    'safety',
    name,
    path,
    looks: looks,
    prepare: (app) {
      app.server
        ..answer(
          'GET $familyPath',
          family ??
              familyJson(
                change: {
                  'kemal': {
                    'closeContactIds': ['ayse', 'nermin'],
                  },
                  'ayse': {
                    'closeContactIds': ['mehmet', 'nermin'],
                  },
                },
              ),
        )
        ..answer(
          'GET $familyPath/members/kemal/safety',
          settings ?? safetyJson(),
        )
        ..answer(
          'GET $familyPath/members/uroma/safety',
          settings ?? safetyJson(),
        )
        ..answer(
          'GET $familyPath/members/ayse/safety',
          settings ?? safetyJson(watches: false),
        );
      if (contacts > 0) {
        app.server.answer(
          'GET $familyPath/members/ayse/emergency-contacts',
          contactsJson(contacts),
        );
      }
    },
    act: tap.isEmpty
        ? null
        : (tester, app) async {
            for (final words in tap) {
              final row = find.text(words(app.l10n));
              // With large letters it stands below the edge.
              await tester.ensureVisible(row);
              await tester.settle();
              await tester.tap(row);
              await tester.settle();
            }
          },
  );

  shot('person', _person, looks: Look.all);
  shot(
    'person-off',
    _person,
    settings: safetyJson(until: '2027-01-06', night: true),
  );
  shot(
    'person-app-off',
    _person,
    looks: Look.all,
    family: familyJson(
      change: {
        'kemal': {'presence': presenceJson('paused', off: true)},
      },
    ),
  );
  shot(
    'person-stopped',
    _person,
    looks: [Look.tr],
    family: familyJson(
      change: {
        'kemal': {'presence': presenceJson('paused')},
      },
    ),
  );
  shot(
    'person-first-off',
    _person,
    family: familyJson(
      change: {
        'kemal': {
          'closeContactIds': ['nermin', 'mehmet'],
        },
        'mehmet': {'presence': presenceJson('paused', off: true)},
      },
    ),
  );
  shot(
    'mine-first-off',
    '/safety',
    looks: [Look.tr],
    family: familyJson(
      change: {
        'mehmet': {'presence': presenceJson('paused', off: true)},
      },
    ),
  );
  shot('person-never', _person, settings: safetyJson(watches: false));
  shot(
    'person-long',
    '/member/uroma/safety',
    family: familyJson(
      who: largeFamily,
      change: {
        'uroma': {
          'closeContactIds': ['ayse', 'selin', 'burak', 'max', 'hasan'],
        },
      },
    ),
  );
  shot('inactivity', _person, tap: [(l) => l.safetyStill(n: 4)]);
  shot(
    'inactivity-short',
    _person,
    settings: safetyJson(hours: 8, to: '15:00'),
    tap: [(l) => l.safetyStill(n: 8)],
  );
  shot(
    'inactivity-off',
    _person,
    tap: [(l) => l.safetyStill(n: 4), (l) => l.safetySwitchOffForNow],
  );
  shot('battery', _person, tap: [(l) => l.safetyBattery(level: _percent(l))]);

  shot('mine', '/safety', looks: Look.all);
  shot(
    'mine-contacts',
    '/safety',
    looks: const [Look.tr, Look.en, Look.deLarge, Look.ar, Look.trHuge],
    contacts: 2,
  );
  shot('mine-alone', '/safety', family: familyJson(who: ['ayse']));
  shot('crash', '/safety', tap: [(l) => l.safetyCrash]);
  shot(
    'crash-off',
    '/safety',
    settings: safetyJson(crash: false),
    tap: [(l) => l.safetyCrash],
  );
  shot('siren-who', '/safety', tap: [(l) => l.safetySiren]);
}

String _percent(L10n l10n) => l10n.corePercent(n: '15');
