import 'dart:async';

import 'package:fambrella/features/sos/ui/rest_screen.dart' show silentPath;

import '../../support/app.dart';
import 'sos_samples.dart';

void main() {
  shotGroup('sos');
  const one = [Look.tr];

  shotScreen('sos', 'rest', Links.emergency);
  shotScreen(
    'sos',
    'rest-alone',
    Links.emergency,
    looks: const [Look.tr, Look.en, Look.deLarge, Look.trHuge],
    prepare: (app) => app.isAlone(),
  );
  shotScreen(
    'sos',
    'rest-alone-texts',
    Links.emergency,
    looks: const [Look.tr, Look.en],
    prepare: (app) => app
      ..isAlone()
      ..choosesSilent(),
  );
  shotScreen(
    'sos',
    'rest-first',
    Links.emergency,
    looks: const [Look.tr, Look.trDark, Look.trLarge, Look.en, Look.ar],
    prepare: (app) => unawaited(app.settings.set('user.sosTried', 'no')),
  );
  shotScreen(
    'sos',
    'practice',
    Links.sosPractice,
    looks: const [Look.tr, Look.ar, Look.trHuge],
  );
  shotScreen(
    'sos',
    'practice-over',
    Links.sosPractice,
    looks: const [Look.tr, Look.deLarge],
    act: (tester, app) async {
      final finger = await holdDown(
        tester,
        find.byType(FbHoldButton),
        const Duration(milliseconds: 2100),
      );
      await finger.up();
      await tester.pump(const Duration(seconds: 14));
    },
  );

  // The licence has ended, and the alarms are closed with it.
  shotScreen(
    'sos',
    'closed',
    Links.emergency,
    looks: const [Look.tr, Look.trDark, Look.en, Look.deLarge, Look.trHuge],
    prepare: (app) => app.losesLicence(alarms: false),
  );
  // Whoever has no map learns it from the strip.
  shotScreen(
    'sos',
    'closed-other',
    Links.licence,
    looks: const [Look.tr, Look.trDark, Look.deLarge],
    prepare: (app) => app
      ..losesLicence()
      ..knowsOf([sosJson()]),
  );

  // The own SOS.
  shotScreen(
    'sos',
    'running',
    Links.emergency,
    prepare: (app) => app.runsSos(
      knows: {
        'mehmet': 'coming',
        'zeynep': 'seen',
        'nermin': 'reached',
        'can': 'reached',
      },
      unreached: ['kemal'],
    ),
  );
  shotScreen(
    'sos',
    'running-late',
    Links.emergency,
    looks: const [Look.tr, Look.en, Look.trHuge],
    prepare: (app) => app
      ..runsSos(
        since: const Duration(minutes: 20),
        knows: {'mehmet': 'coming', 'zeynep': 'reached'},
      )
      ..knowsOf([
        sosJson(
          id: 'sos-1',
          who: 'ayse',
          since: const Duration(minutes: 20),
          knows: {'mehmet': 'coming', 'zeynep': 'reached'},
          comingAgo: const Duration(minutes: 12),
        ),
      ]),
  );
  shotScreen(
    'sos',
    'running-start',
    Links.emergency,
    looks: one,
    prepare: (app) => app.runsSos(
      stage: SosStage.sending,
      since: const Duration(seconds: 2),
      sms: texts(SosSmsState.waiting),
    ),
  );
  shotScreen(
    'sos',
    'running-first',
    Links.emergency,
    looks: const [Look.tr, Look.en, Look.trHuge],
    prepare: (app) => app.runsSos(
      since: const Duration(seconds: 2),
      knows: {'nermin': 'reached'},
    ),
  );
  shotScreen(
    'sos',
    'running-sms',
    Links.emergency,
    looks: const [Look.tr, Look.deLarge],
    prepare: (app) => app.runsSos(
      since: const Duration(seconds: 23),
      sms: texts(SosSmsState.sent, last: SosSmsState.waiting),
    ),
    act: (_, app) async => app.setOnline(false),
  );
  shotScreen(
    'sos',
    'running-nobody',
    Links.emergency,
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: (app) => app.runsSos(
      stage: SosStage.sending,
      since: const Duration(seconds: 41),
      sms: texts(SosSmsState.none),
    ),
    act: (_, app) async => app.setOnline(false),
  );
  shotScreen(
    'sos',
    'running-many',
    Links.emergency,
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) => app
      ..server.answer('GET $familyPath', familyJson(who: largeFamily))
      ..runsSos(
        knows: {
          'mehmet': 'seen',
          'selin': 'reached',
          'uroma': 'coming',
          'max': 'seen',
        },
      ),
  );
  shotScreen(
    'sos',
    'strip',
    Links.home,
    looks: one,
    prepare: (app) => app.runsSos(knows: {'mehmet': 'coming'}),
  );

  // Somebody else's.
  shotScreen(
    'sos',
    'received',
    Links.sos('sos-zeynep'),
    prepare: (app) => app.knowsOf([
      sosJson(
        hasWay: true,
        knows: {'ayse': 'seen', 'mehmet': 'coming', 'nermin': 'seen'},
      ),
    ]),
  );
  shotScreen(
    'sos',
    'received-waiting',
    Links.sos('sos-zeynep'),
    looks: const [Look.tr, Look.trDark, Look.en, Look.trHuge],
    prepare: (app) => app.knowsOf([sosJson()]),
    act: (tester, app) async {
      app.setOnline(false);
      await tester.tap(find.byType(FbButton).first);
    },
  );
  shotScreen(
    'sos',
    'received-two',
    Links.sos('sos-zeynep'),
    looks: one,
    prepare: (app) => app.knowsOf([
      sosJson(at: null),
      sosJson(id: 'sos-kemal', who: 'kemal', kind: 'crash'),
    ]),
  );
  shotScreen(
    'sos',
    'received-silent',
    Links.sos('sos-zeynep'),
    looks: const [Look.tr, Look.trDark],
    prepare: (app) => app.knowsOf([
      sosJson(kind: 'silent', knows: {'ayse': 'seen', 'nermin': 'coming'}),
    ]),
  );
  shotScreen(
    'sos',
    'received-over',
    Links.sos('sos-zeynep'),
    looks: one,
    prepare: (app) => app.knowsOf([
      sosJson(reason: 'safe', hasWay: true, since: const Duration(minutes: 22)),
    ]),
  );
  shotScreen(
    'sos',
    'banner',
    Links.home,
    looks: one,
    prepare: (app) => app.knowsOf([sosJson()]),
  );

  // The silent one.
  shotScreen(
    'sos',
    'silent-start',
    silentPath,
    prepare: (app) => app.choosesSilent(),
  );
  shotScreen(
    'sos',
    'silent',
    Links.sos('sos-1'),
    prepare: (app) => app.runsSos(
      kind: SosKind.silent,
      knows: {'nermin': 'seen', 'kemal': 'reached'},
    ),
  );
  shotScreen(
    'sos',
    'silent-end',
    '${Links.sos('sos-1')}/end',
    prepare: (app) => app
      ..choosesSilent(to: ['nermin', 'kemal', 'zeynep'])
      ..runsSos(
        kind: SosKind.silent,
        knows: {'nermin': 'coming', 'kemal': 'seen', 'zeynep': 'seen'},
      ),
  );
  shotScreen(
    'sos',
    'silent-end-nobody',
    '${Links.sos('sos-1')}/end',
    looks: one,
    prepare: (app) => app
      ..choosesSilent()
      ..runsSos(kind: SosKind.silent),
  );
  shotScreen(
    'sos',
    'silent-people',
    Links.silentSosPeople,
    prepare: (app) => app.choosesSilent(
      to: ['nermin', 'kemal'],
      contacts: ['selin'],
      sameNumber: ['second'],
      gone: ['Elif'],
    ),
  );

  shotScreen(
    'sos',
    'crash',
    Links.menu,
    looks: const [Look.tr, Look.trDark, Look.en, Look.trHuge],
    act: (tester, app) async {
      unawaited(app.router.push(Links.crashDrill));
      await tester.settle();
    },
  );
}
