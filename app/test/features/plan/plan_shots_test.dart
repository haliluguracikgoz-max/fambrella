import '../../support/app.dart';
import 'plan_samples.dart';

void main() {
  shotGroup('plan', columns: 6);

  shotScreen(
    'plan',
    'plan',
    Links.plan,
    looks: const [...Look.all, Look.trLarge],
    prepare: FakePlay.new,
  );
  shotScreen(
    'plan',
    'soon',
    Links.plan,
    looks: const [Look.tr, Look.trDark],
    prepare: (app) => FakePlay(app).sells = const [],
  );
  shotScreen(
    'plan',
    'silent',
    Links.plan,
    looks: const [Look.tr, Look.deLarge],
    prepare: (app) => FakePlay(app).isSilent = true,
  );
  shotScreen(
    'plan',
    'refused',
    Links.plan,
    looks: const [Look.tr, Look.deLarge],
    prepare: (app) => FakePlay(app).refusal = const FakeError(
      422,
      'purchase_invalid',
      message: 'Bu satın alma başka bir hesaba ait.',
    ),
    act: (tester, app) => tester.tap(find.text(app.l10n.planGet)),
  );
  shotScreen(
    'plan',
    'waits',
    Links.plan,
    looks: const [Look.tr, Look.ar],
    prepare: (app) => FakePlay(app).has = const PaymentWaits(),
  );
  shotScreen(
    'plan',
    'paid',
    Links.plan,
    looks: const [Look.tr],
    prepare: (app) {
      FakePlay(app).has = Paid(purchaseFor(familyId));
      app.server.on(billing, (_) => throw const FakePage(503));
    },
  );
  shotScreen(
    'plan',
    'elsewhere',
    Links.plan,
    looks: const [Look.tr, Look.trDark, Look.deLarge],
    prepare: (app) {
      joinOther(app);
      FakePlay(app).isPaidFor(otherId);
    },
  );
  shotScreen(
    'plan',
    'on',
    Links.plan,
    looks: const [Look.tr, Look.trDark, Look.deLarge, Look.ar],
    prepare: (app) => FakePlay(app).isPaidFor(familyId),
  );
  shotScreen(
    'plan',
    'on-cancelled',
    Links.plan,
    looks: const [Look.tr, Look.trLarge],
    prepare: (app) => FakePlay(app)
      ..isPaidFor(familyId)
      ..renews = false,
  );
  shotScreen(
    'plan',
    'on-others',
    Links.plan,
    looks: const [Look.tr],
    prepare: (app) => FakePlay(app).payers[familyId] = 'mehmet',
  );
}
