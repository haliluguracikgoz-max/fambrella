import 'dart:async';
import 'dart:ui' show Size;

import 'package:fambrella/features/simple/ui/big_leave.dart';
import 'package:flutter/material.dart'
    show MaterialPageRoute, Navigator, NavigatorState;

import '../../support/app.dart';
import 'simple_samples.dart';

void main() {
  void shot(
    String name, {
    List<Look> looks = const [Look.tr],
    String path = Links.simple,
    void Function(TestApp app) prepare = bigButtons,
    Future<void> Function(WidgetTester tester, TestApp app)? act,
  }) => shotScreen(
    'simple',
    name,
    path,
    me: 'nermin',
    looks: looks,
    prepare: prepare,
    act: act,
  );

  shotGroup('simple');
  shot(
    'home',
    looks: const [
      Look.tr,
      Look.trDark,
      Look.en,
      Look.de,
      Look.ar,
      Look.trLarge,
      Look.trHuge,
      Look.arHuge,
    ],
  );
  shot(
    'home on a small phone',
    looks: [
      Look.trHuge.copyWith(size: const Size(360, 640)),
      Look.de.copyWith(size: const Size(360, 640)),
    ],
  );
  shot(
    'told',
    looks: const [Look.tr, Look.trDark, Look.trHuge],
    act: (tester, app) async {
      await tester.tap(find.text(app.l10n.simpleOk));
      await tester.settle();
    },
  );
  shot(
    'waiting for the internet',
    looks: const [Look.tr, Look.trHuge],
    act: (tester, app) async {
      app.setOnline(false);
      await tester.tap(find.text(app.l10n.simpleOk));
      await tester.settle();
    },
  );
  shot(
    'asked',
    looks: const [Look.tr, Look.ar],
    prepare: (app) {
      bigButtons(app);
      app.server.checkins([
        checkinJson(from: ['ayse', 'zeynep'], to: 'nermin'),
      ]);
    },
    act: (tester, app) async {
      await tester.settle();
      app.router.go(Links.simple);
      await tester.settle();
    },
  );
  shot(
    'help is running',
    act: (tester, app) async {
      await app.phone.alert.startSos(kind: SosKind.sos);
      await tester.settle();
    },
  );
  shot(
    'help asked',
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    act: (tester, app) async {
      await tester.tap(find.text(app.l10n.simpleHelp));
      await tester.settle();
    },
  );
  shot(
    'help held',
    act: (tester, app) async {
      await tester.startGesture(
        tester.getCenter(find.text(app.l10n.simpleHelp)),
      );
      await tester.pump(const Duration(milliseconds: 1200));
    },
  );

  const call = '${Links.simple}/call';
  void teachPlaces(TestApp app, {List<Json> more = const []}) => bigButtons(
    app,
    more: more,
    change: {
      'mehmet': {'presence': presenceJson('ok', place: 'office')},
      'kemal': {'presence': presenceJson('ok', place: 'home')},
    },
  );
  shot(
    'call',
    path: call,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.en,
      Look.ar,
      Look.trLarge,
      Look.trHuge,
    ],
    prepare: teachPlaces,
  );
  shot(
    'call twelve people',
    path: call,
    looks: [Look.tr.copyWith(size: const Size(360, 1500)), Look.trHuge],
    prepare: (app) => teachPlaces(app, more: sixMore()),
  );
  shot(
    'call one',
    path: call,
    prepare: (app) => bigButtons(app, who: ['nermin', 'ayse']),
  );
  shot(
    'call nobody',
    path: call,
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) => bigButtons(app, who: ['nermin']),
  );

  shot(
    'introduction',
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app) => bigButtons(app, isNew: true),
  );
  shot(
    'leaving',
    looks: const [Look.tr, Look.trDark, Look.de, Look.ar, Look.trHuge],
    act: (tester, app) async {
      await tester.tap(find.byIcon(FbIcons.gearSix));
      await tester.settle();
    },
  );
  shot(
    'leaving without internet',
    act: (tester, app) async {
      app.setOnline(false);
      await tester.tap(find.byIcon(FbIcons.gearSix));
      await tester.settle();
      await tester.tap(find.text(app.l10n.simpleLeaveYes));
      await tester.settle();
    },
  );
  shot(
    'suggestion',
    looks: const [Look.tr, Look.trDark, Look.en, Look.trHuge],
    act: (tester, app) async {
      final navigator = tester.state<NavigatorState>(
        find.byType(Navigator).first,
      );
      unawaited(
        navigator.push(
          MaterialPageRoute<void>(builder: (_) => const BigSuggestion()),
        ),
      );
      await tester.settle();
    },
  );
}
