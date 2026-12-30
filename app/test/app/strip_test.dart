import 'package:fambrella/app/feature_modules.dart';
import 'package:flutter/material.dart';

import '../features/sos/sos_samples.dart';
import '../support/app.dart';

/// What goes on stands under the clock of every page, and no page has to know of it.
void main() {
  final isTripOn = StateProvider((ref) => true);
  final isHelpOn = StateProvider((ref) => false);

  FeatureModule feature(
    String name,
    HomeBannerPriority priority,
    StateProvider<bool> isOn,
  ) => FeatureModule(
    name: name,
    routes: [
      GoRoute(
        path: '/$name',
        builder: (_, _) => FbPage(title: name, body: const FbTextField()),
      ),
    ],
    strip: (ref) => ref.watch(isOn)
        ? RunningStrip(
            priority: priority,
            label: (format) => '$name ${format.clock(format.now)}',
            spoken: (_) => '$name is on',
            path: '/$name',
          )
        : null,
  );

  void prepare(WidgetTester tester, TestApp app) {
    tester.view.padding = const FakeViewPadding(top: 28, bottom: 24);
    app.replace.add(
      featureModulesProvider.overrideWithValue([
        ...featureModules,
        feature('trip', HomeBannerPriority.running, isTripOn),
        feature('help', HomeBannerPriority.sos, isHelpOn),
      ]),
    );
  }

  Finder strip(String name) => find.textContaining('$name 09:');

  testApp('the most urgent one is shown, and every page makes room for it', (
    tester,
    app,
  ) async {
    prepare(tester, app);
    app.container.read(isTripOn.notifier).state = false;
    await app.open(tester, path: '/help');
    await tester.settle();
    final before = tester.getTopLeft(find.byType(FbTextField));

    app.container.read(isTripOn.notifier).state = true;
    await tester.settle();
    expect(strip('trip'), findsOneWidget);
    final after = tester.getTopLeft(find.byType(FbTextField));
    expect(after.dy - before.dy, 36);
    expect(
      tester.getRect(strip('trip')).bottom,
      lessThan(tester.getRect(find.byTooltip(app.l10n.coreBack)).top),
    );

    app.container.read(isHelpOn.notifier).state = true;
    app.router.go(Links.menu);
    await tester.settle();
    expect(strip('help'), findsOneWidget);
    expect(strip('trip'), findsNothing);
    expectTouchable(tester);
  });

  testApp('a tap leads to where it belongs, and there it says nothing', (
    tester,
    app,
  ) async {
    prepare(tester, app);
    await app.open(tester, path: Links.menu);
    await tester.settle();
    await tester.tap(strip('trip'));
    await tester.settle();
    expect(app.path, '/trip');
    expect(strip('trip'), findsNothing);

    await tester.tap(find.byTooltip(app.l10n.coreBack));
    await tester.settle();
    expect(app.path, Links.menu);
    expect(strip('trip'), findsOneWidget);
  });

  testApp('a page keeps what was typed while a strip comes and goes', (
    tester,
    app,
  ) async {
    prepare(tester, app);
    app.container.read(isTripOn.notifier).state = false;
    await app.open(tester, path: '/help');
    await tester.settle();
    await tester.enterText(find.byType(TextField), 'Süt');
    app.container.read(isTripOn.notifier).state = true;
    await tester.settle();
    expect(find.text('Süt'), findsOneWidget);
    app.container.read(isTripOn.notifier).state = false;
    await tester.settle();
    expect(strip('trip'), findsNothing);
    expect(find.text('Süt'), findsOneWidget);
  });

  testApp('it is there for somebody who is not signed in, too', me: null, (
    tester,
    app,
  ) async {
    prepare(tester, app);
    await app.open(tester, path: Links.welcome);
    await tester.settle();
    expect(strip('trip'), findsOneWidget);
  });

  for (final (page, isIn) in [
    (Links.sos('sos-1'), 'on its page'),
    (Links.emergency, 'in its tab'),
  ]) {
    testApp('the own SOS has the screen for itself, $isIn', (
      tester,
      app,
    ) async {
      prepare(tester, app);
      app.container.read(isTripOn.notifier).state = false;
      app.runsSos();
      await app.open(tester, path: page);
      await tester.settle();
      final button = find.byType(FbHoldBar);
      final before = tester.getRect(button);

      app.container.read(isTripOn.notifier).state = true;
      app.container.read(isHelpOn.notifier).state = true;
      await tester.settle();
      expect(strip('trip'), findsNothing);
      expect(strip('help'), findsNothing);
      expect(tester.getRect(button), before);

      app.phone.alert.setSos(null);
      await tester.settle();
      expect(strip('help'), findsOneWidget);
    });
  }

  testApp('the page of somebody else keeps them', (tester, app) async {
    prepare(tester, app);
    app.runsSos();
    await app.open(tester, path: Links.sos('sos-of-another'));
    await tester.settle();
    expect(strip('trip'), findsNothing, reason: 'the own SOS is more urgent');
    expect(find.textContaining(app.l10n.sosStrip(time: '')), findsOneWidget);
  });

  testApp('a screen reader hears it once, not every second', (
    tester,
    app,
  ) async {
    final semantics = tester.ensureSemantics();
    prepare(tester, app);
    await app.open(tester, path: Links.menu);
    await tester.settle();
    expect(find.bySemanticsLabel('trip is on'), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp('trip 09:')), findsNothing);
    semantics.dispose();
  });
}
