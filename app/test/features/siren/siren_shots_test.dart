import '../../support/app.dart';
import 'siren_samples.dart';

void main() {
  shotGroup('siren');

  void answer(
    TestApp app,
    List<Json> items, {
    List<String> refusedBy = const [],
  }) => app.server.answer(
    'GET $sirensPath',
    sirensJson(items: items, refusedBy: refusedBy),
  );

  shotScreen(
    'siren',
    'choose',
    Links.siren('zeynep'),
    prepare: (app) => answer(app, const []),
    act: (tester, app) => tester.tap(find.text(app.l10n.sirenCallMe)),
  );
  shotScreen(
    'siren',
    'nobody',
    Links.siren(),
    looks: const [Look.tr],
    prepare: (app) => answer(app, const [], refusedBy: ['can']),
  );
  shotScreen(
    'siren',
    'many',
    Links.siren('zeynep'),
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) {
      app.server.answer('GET $familyPath', familyJson(who: largeFamily));
      answer(app, const []);
    },
  );
  shotScreen(
    'siren',
    'running',
    Links.siren(),
    prepare: (app) => answer(app, [
      sirenJson(
        to: {'zeynep': 'ringing', 'can': 'answered', 'kemal': 'unreachable'},
      ),
    ]),
  );
  shotScreen(
    'siren',
    'pause',
    Links.siren(),
    looks: const [Look.tr],
    prepare: (app) => answer(app, [
      sirenJson(since: const Duration(seconds: 84), to: {'zeynep': 'ringing'}),
    ]),
  );
  // It ends while one looks at it: the page then says how.
  void ended(String name, Map<String, String> to, {List<Look>? looks}) =>
      shotScreen(
        'siren',
        name,
        Links.siren(),
        looks: looks ?? const [Look.tr],
        prepare: (app) => answer(app, [
          sirenJson(to: {for (final id in to.keys) id: 'ringing'}),
        ]),
        act: (tester, app) async {
          answer(app, [sirenJson(to: to)]);
          app.server.emit('siren.changed', {
            'id': 'siren-1',
            'memberId': 'can',
          });
          await tester.settle();
        },
      );
  ended(
    'mixed',
    {'can': 'answered', 'kemal': 'unreachable', 'nermin': 'failed'},
    looks: const [Look.tr, Look.deLarge, Look.trHuge],
  );
  ended('answered', {'zeynep': 'answered'});
  ended('refused', {'zeynep': 'not_allowed', 'can': 'limited'});

  shotScreen(
    'siren',
    'offline',
    Links.siren('zeynep'),
    looks: const [Look.tr, Look.ar],
    prepare: (app) => answer(app, const []),
    act: (tester, app) async {
      app.setOnline(false);
      final finger = await holdDown(
        tester,
        find.byType(FbHoldButton),
        const Duration(milliseconds: 2100),
      );
      await finger.up();
      await tester.settle();
    },
  );
  shotScreen(
    'siren',
    'try',
    Links.siren('zeynep'),
    looks: const [Look.tr],
    prepare: (app) => answer(app, const []),
    act: (tester, app) => tester.tap(find.byIcon(FbIcons.speakerHigh)),
  );
}
