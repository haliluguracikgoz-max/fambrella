import 'dart:async';

import 'package:fambrella/features/licence/data/shop.dart';

import '../../support/app.dart';
import 'licence_samples.dart';

void main() {
  shotGroup('licence', columns: 6);

  void Function(TestApp) store([void Function(FakeShop shop)? change]) =>
      (app) => change == null ? FakeShop(app) : change(FakeShop(app));
  void Function(TestApp) over(
    Json licence, [
    void Function(FakeShop shop)? change,
  ]) => (app) {
    setLicence(app, licence);
    store(change)(app);
  };
  Future<void> subscribe(WidgetTester tester, TestApp app) async {
    await tester.tap(find.text(app.l10n.licenceSubscribe));
    await tester.settle();
  }

  // Zeynep is 15.
  void Function(TestApp) child(
    Json licence, [
    void Function(FakeShop shop)? change,
  ]) => (app) {
    setLicence(app, licence, me: 'zeynep');
    store(change)(app);
  };
  Future<void> buy(WidgetTester tester, TestApp app) async {
    await tester.tap(find.text(app.l10n.licenceBuy));
    await tester.settle();
  }

  shotScreen(
    'licence',
    'trial',
    Links.licence,
    looks: const [...Look.all, Look.trLarge, Look.arDark, Look.arHuge],
    prepare: store(),
  );
  shotScreen(
    'licence',
    'trial-long',
    Links.licence,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: over(longTrialJson),
  );
  shotScreen(
    'licence',
    'opened-again',
    Links.licence,
    looks: const [Look.tr, Look.trHuge],
    prepare: over(endedJson),
    act: (tester, app) async {
      setLicence(app, longTrialJson);
      app.server.emit('licence.changed', longTrialJson);
      await tester.settle();
    },
  );
  shotScreen(
    'licence',
    'loading',
    Links.licence,
    looks: const [Look.tr],
    prepare: store((shop) => shop.holds = Completer()),
  );
  shotScreen(
    'licence',
    'no-store',
    Links.licence,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: store((shop) => shop.problem = ShopProblem.noStore),
  );
  shotScreen(
    'licence',
    'trial-pending',
    Links.licence,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: store((shop) => shop.bought = Checkout.waits),
    act: subscribe,
  );
  shotScreen(
    'licence',
    'ended',
    Links.licence,
    looks: const [...Look.all, Look.trLarge, Look.arDark, Look.arHuge],
    prepare: over(endedJson),
  );
  shotScreen(
    'licence',
    'ended-year',
    Links.licence,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: over(endedYearJson),
  );
  shotScreen(
    'licence',
    'ended-without-alarms',
    Links.licence,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: over(endedWithoutAlarmsJson),
  );
  shotScreen(
    'licence',
    'pending',
    Links.licence,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: over(endedJson, (shop) => shop.bought = Checkout.waits),
    act: subscribe,
  );
  shotScreen(
    'licence',
    'paid',
    Links.licence,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: over(endedJson),
    act: (tester, app) async {
      await subscribe(tester, app);
      await tester.pump(const Duration(seconds: 3));
      await tester.pump(const Duration(seconds: 6));
    },
  );
  shotScreen(
    'licence',
    'paid-late',
    Links.licence,
    looks: const [Look.tr],
    prepare: store(),
    act: (tester, app) async {
      await subscribe(tester, app);
      await tester.pump(const Duration(seconds: 3));
      await tester.pump(const Duration(seconds: 6));
      await tester.settle();
      await tester.pump(const Duration(minutes: 1));
    },
  );
  shotScreen(
    'licence',
    'failed',
    Links.licence,
    looks: const [Look.tr, Look.trDark, Look.trHuge, Look.deLarge, Look.ar],
    prepare: store((shop) => shop.bought = Checkout.failed),
    act: subscribe,
  );
  shotScreen(
    'licence',
    'simple-failed',
    Links.licence,
    me: 'nermin',
    looks: const [...Look.all, Look.trLarge, Look.arDark, Look.arHuge],
    prepare: (app) {
      setLicence(app, endedJson, me: 'nermin');
      useBigButtons(app);
      FakeShop(app).bought = Checkout.failed;
    },
    act: subscribe,
  );
  shotScreen(
    'licence',
    'simple-pending',
    Links.licence,
    me: 'nermin',
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: (app) {
      setLicence(app, endedJson, me: 'nermin');
      useBigButtons(app);
      FakeShop(app).bought = Checkout.waits;
    },
    act: subscribe,
  );
  shotScreen(
    'licence',
    'other-account',
    Links.licence,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: over(endedJson, (shop) => shop.bought = Checkout.elsewhere),
    act: subscribe,
  );
  shotScreen(
    'licence',
    'opened',
    Links.licence,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: over(endedJson),
    act: (tester, app) async {
      setLicence(app, paidLicenceJson());
      await subscribe(tester, app);
    },
  );
  shotScreen(
    'licence',
    'simple',
    Links.licence,
    me: 'nermin',
    looks: const [...Look.all, Look.trLarge, Look.arDark, Look.arHuge],
    prepare: (app) {
      setLicence(app, endedJson, me: 'nermin');
      useBigButtons(app);
      FakeShop(app);
    },
  );
  shotScreen(
    'licence',
    'active',
    Links.licence,
    looks: const [...Look.all, Look.trLarge, Look.arDark, Look.arHuge],
    prepare: over(paidLicenceJson()),
  );
  shotScreen(
    'licence',
    'settings-closed',
    Links.licence,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: over(endedJson),
    act: (tester, app) => tester.tap(find.byTooltip(app.l10n.settingsTitle)),
  );
  shotScreen(
    'licence',
    'child',
    Links.licence,
    me: 'zeynep',
    looks: const [...Look.all, Look.trLarge, Look.arDark, Look.arHuge],
    prepare: store(),
  );
  shotScreen(
    'licence',
    'child-ended',
    Links.licence,
    me: 'zeynep',
    looks: const [...Look.all, Look.trLarge, Look.arDark, Look.arHuge],
    prepare: child(endedOnceJson),
  );
  shotScreen(
    'licence',
    'child-simple',
    Links.licence,
    me: 'zeynep',
    looks: const [...Look.all, Look.trLarge, Look.arDark, Look.arHuge],
    prepare: (app) {
      child(endedJson)(app);
      useBigButtons(app, me: 'zeynep');
    },
  );
  shotScreen(
    'licence',
    'child-waits',
    Links.licence,
    me: 'zeynep',
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: child(endedJson, (shop) => shop.bought = Checkout.waits),
    act: buy,
  );
  shotScreen(
    'licence',
    'child-waits-trial',
    Links.licence,
    me: 'zeynep',
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: store((shop) => shop.bought = Checkout.waits),
    act: buy,
  );
  shotScreen(
    'licence',
    'child-active',
    Links.licence,
    me: 'zeynep',
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: child(paidYearJson()),
  );
  shotScreen(
    'licence',
    'child-next-year',
    Links.licence,
    me: 'zeynep',
    looks: const [...Look.all, Look.trLarge, Look.arDark, Look.arHuge],
    prepare: child(yearNearlyOverJson),
  );
  shotScreen(
    'licence',
    'child-next-year-waits',
    Links.licence,
    me: 'zeynep',
    looks: const [
      Look.tr,
      Look.trDark,
      Look.trLarge,
      Look.trHuge,
      Look.ar,
      Look.arHuge,
    ],
    prepare: child(yearNearlyOverJson, (shop) => shop.bought = Checkout.waits),
    act: buy,
  );
}
