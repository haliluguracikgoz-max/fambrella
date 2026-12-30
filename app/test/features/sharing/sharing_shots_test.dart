import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'shares.dart';

void main() {
  shotGroup('sharing', columns: 6);

  void asDrawn(TestApp app) => teachShares(
    app,
    mine: {
      'nermin': shareJson('precise', temp: 'approximate', until: today(20)),
    },
    theirs: {'kemal': 'off'},
  );

  shotScreen('sharing', 'overview', Links.sharing, prepare: asDrawn);

  shotScreen('sharing', 'person', '/sharing/nermin', prepare: asDrawn);

  shotScreen(
    'sharing',
    'child',
    '/sharing/ayse?mode=off',
    me: 'zeynep',
    prepare: (app) => teachShares(app, me: 'zeynep'),
    act: (tester, app) async {
      final hour = find.text(app.l10n.sharingHours(n: 1));
      await tester.ensureVisible(hour);
      await tester.settle();
      await tester.tap(hour);
    },
  );

  const few = [Look.tr, Look.trDark, Look.en];

  shotScreen(
    'sharing',
    'precise',
    '/sharing/nermin',
    looks: few,
    prepare: teachShares,
  );

  shotScreen(
    'sharing',
    'everybody',
    '/sharing/all?mode=off',
    looks: few,
    prepare: asDrawn,
  );

  const large = [Look.tr, Look.trLarge, Look.trHuge];

  void allOfThem(TestApp app) {
    teachShares(app, who: largeFamily, theirs: {'hasan': 'off'});
    app.server.answer('GET $familyPath', familyJson(who: largeFamily));
  }

  shotScreen(
    'sharing',
    'many',
    Links.sharing,
    looks: large,
    prepare: allOfThem,
    act: (tester, app) async {
      await tester.drag(find.byType(CustomScrollView), const Offset(0, -600));
    },
  );

  shotScreen(
    'sharing',
    'long',
    '/sharing/uroma?mode=approximate',
    looks: large,
    prepare: allOfThem,
  );

  shotScreen(
    'sharing',
    'nobody',
    Links.sharing,
    looks: few,
    prepare: (app) => teachShares(
      app,
      mine: {for (final id in everybody) id: shareJson('off')},
    ),
  );

  shotScreen(
    'sharing',
    'not-sent',
    Links.sharing,
    looks: few,
    prepare: (app) {
      asDrawn(app);
      app.phone.location.setState(
        const TrackingState(
          TrackingMode.paused,
          reason: PauseReason.permission,
        ),
      );
    },
  );

  shotScreen(
    'sharing',
    'alone',
    Links.sharing,
    looks: few,
    prepare: (app) {
      teachShares(app, who: ['ayse']);
      app.server.answer('GET $familyPath', familyJson(who: ['ayse']));
    },
  );
}
