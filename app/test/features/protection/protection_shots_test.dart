import 'package:clock/clock.dart';

import '../../support/app.dart';
import '../../support/protection.dart';
import '../../support/safety.dart';

/// "Koruma durumu", as in `docs/SCREENS.md`, "f-safety".
void main() {
  shotGroup('protection');

  const few = [Look.tr, Look.trDark, Look.deLarge, Look.ar];

  LinkDiaryEntry line(int daysAgo, int hour, int minute, String event) =>
      LinkDiaryEntry(
        at: DateTime(2026, 12, 30 - daysAgo, hour, minute),
        event: event,
      );

  /// Three times yesterday, once on Sunday.
  final diary = [
    line(1, 17, 25, 'connected'),
    line(1, 17, 0, 'dropped'),
    line(1, 13, 10, 'connected'),
    line(1, 13, 0, 'dropped'),
    line(1, 3, 8, 'connected'),
    line(1, 3, 0, 'dropped'),
    line(3, 9, 4, 'connected'),
    line(3, 9, 0, 'dropped'),
    line(7, 9, 0, 'connected'),
  ];

  void shot(
    String name, {
    String path = '/protection',
    List<Look> looks = few,
    Set<Guard> lacks = const {},
    void Function(TestApp app)? prepare,
    List<String Function(L10n l10n)> tap = const [],
  }) => shotScreen(
    'protection',
    name,
    path,
    looks: looks,
    prepare: (app) {
      app.phone.core
        ..setLink(
          LinkState(
            connected: true,
            since: clock.now().subtract(const Duration(days: 3)),
          ),
        )
        ..lacks(lacks)
        ..diary = lacks.contains(Guard.battery) ? diary : diary.sublist(8);
      app.server.answer('GET $familyPath/members/ayse/safety', safetyJson());
      prepare?.call(app);
    },
    act: tap.isEmpty
        ? null
        : (tester, app) async {
            for (final words in tap) {
              final row = find.text(words(app.l10n));
              await tester.ensureVisible(row);
              await tester.settle();
              await tester.tap(row);
              await tester.settle();
            }
          },
  );

  shot('ok', looks: Look.all);
  shot('ok-open', tap: [(l) => l.protectionAllFine]);
  shot(
    'ok-many',
    looks: [Look.tr],
    prepare: (app) =>
        app.server.answer('GET $familyPath', familyJson(who: largeFamily)),
  );
  shot(
    'missing',
    looks: Look.all,
    lacks: const {Guard.battery, Guard.silentOverride},
  );
  shot('all-missing', lacks: Guard.values.toSet());
  shot(
    'maker',
    looks: [Look.tr, Look.deLarge],
    lacks: const {Guard.battery},
    prepare: (app) => app.phone.core.steps[Guard.battery] = GuardStep.maker,
  );
  shot(
    'mute',
    looks: [Look.tr, Look.trDark],
    lacks: const {Guard.silentOverride},
    prepare: (app) => app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'ayse': {
            'presence': {'state': 'ok', 'ringer': 'total_silence'},
          },
        },
      ),
    ),
  );
  shot(
    'no-link',
    prepare: (app) => app.phone.core.setLink(
      LinkState(
        connected: false,
        since: clock.now(),
        reason: LinkReason.noNetwork,
      ),
    ),
  );
  shot(
    'days',
    lacks: const {Guard.battery, Guard.silentOverride},
    tap: [(l) => l.protectionConnected],
  );
  shot(
    'days-sent',
    looks: [Look.tr],
    prepare: (app) => app.server.answer('POST /protection/test', null),
    tap: [(l) => l.protectionConnectedNow, (l) => l.protectionTryMessage],
  );
  shot('stop', tap: [(l) => l.protectionStop]);
  shot(
    'stopped',
    looks: Look.all,
    tap: [(l) => l.protectionStop, (l) => l.protectionStopIt],
  );

  void person(String name, Json phone, {List<Look> looks = few}) => shot(
    name,
    path: '/member/kemal/protection',
    looks: looks,
    prepare: (app) =>
        app.server.answer('GET $familyPath/members/kemal/protection', phone),
  );
  person('person', protectionJson(guards: {'battery': 'missing'}));
  person('person-ok', protectionJson(), looks: [Look.tr, Look.trDark]);
  person(
    'person-away',
    protectionJson(isConnected: false, seen: const Duration(hours: 2)),
    looks: [Look.tr],
  );
  person('person-off', protectionJson(isOff: true), looks: [Look.tr, Look.ar]);
  // The row that leads there says it in a word.
  shotScreen(
    'protection',
    'person-row',
    Links.person('kemal'),
    looks: const [Look.tr, Look.ar],
    prepare: (app) => app.server.answer(
      'GET $familyPath/members/kemal/protection',
      protectionJson(),
    ),
  );
}
