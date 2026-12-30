import 'package:fambrella/features/plan/data/payment.dart';

import '../../support/app.dart';
import 'plan_samples.dart';

const _shown = 'user.plusShown';

void main() {
  test('Google Play learns a hash and not the family', () {
    // The server works out the same.
    expect(
      accountOf('yilmaz'),
      '39343e241e472bfa799b5c1212b4b07c45e691afa7043405c50adf191d6d158f',
    );
    expect(
      accountOf('0b0f7c1e-6d1c-4a34-9d5e-2f6f0c1f7a11'),
      'ffbe77587775ea4c835d84683efc176dfb40b0cfe85eb3b523a284511f58952d',
    );
  });

  testApp('shows our server at every start what is paid', (tester, app) async {
    final play = FakePlay(app)..isPaidFor(familyId);
    await app.open(tester);
    await tester.settle();
    expect(play.proofs, [
      {
        'familyId': familyId,
        'purchase': '{"productId":"family_plus","purchaseToken":"token-1"}',
        'signature': 'c2lnbmF0dXJl',
      },
    ]);
    // Google Play has known it for long.
    expect(play.confirmed, isEmpty);
  });

  testData('and once a day', (time, app) {
    final play = FakePlay(app)..isPaidFor(familyId);
    app.read(paymentProvider.notifier).check().ignore();
    time.elapse(const Duration(seconds: 1));
    expect(play.proofs, hasLength(1));
    time.elapse(const Duration(hours: 12));
    expect(play.proofs, hasLength(1));
    time.elapse(const Duration(hours: 12));
    expect(play.proofs, hasLength(2));
    time.elapse(const Duration(days: 1));
    expect(play.proofs, hasLength(3));
  });

  testApp('finds what was paid before the app was closed', (tester, app) async {
    final play = FakePlay(app)..has = Paid(purchaseFor(familyId));
    await app.open(tester);
    await tester.settle();
    expect(play.proofs.single['familyId'], familyId);
    expect(play.confirmed, ['token-1']);
    expect(app.read(familyNowProvider)?.plan, FamilyPlan.plus);
  });

  testApp('Google Play hears of it only after our server has said yes', (
    tester,
    app,
  ) async {
    final play = FakePlay(app)..has = Paid(purchaseFor(familyId));
    app.server.on(billing, (_) => throw const FakePage(503));
    await app.open(tester);
    await tester.settle();
    expect(app.server.called(billing), hasLength(1));
    expect(play.confirmed, isEmpty);
    expect(app.read(paymentProvider), isA<PaidFor>());

    // Our server is back, and so is the internet.
    app.server.on(billing, (_) => play.planOf(familyId));
    app.setOnline(false);
    await tester.settle();
    app.setOnline(true);
    await tester.settle();
    expect(app.server.called(billing), hasLength(2));
    expect(play.confirmed, ['token-1']);

    // Everything is said, so the next time nothing happens.
    app.setOnline(false);
    await tester.settle();
    app.setOnline(true);
    await tester.settle();
    expect(app.server.called(billing), hasLength(2));
  });

  testApp('what our server refuses stays unconfirmed', (tester, app) async {
    final play = FakePlay(app)
      ..has = Paid(purchaseFor(familyId))
      ..refusal = const FakeError(422, 'purchase_invalid');
    await app.open(tester);
    await tester.settle();
    expect(play.proofs, hasLength(1));
    expect(play.confirmed, isEmpty);
    expect(
      app.read(paymentProvider),
      isA<NothingPaid>().having((p) => p.refusal, 'refusal', isNotNull),
    );
  });

  group('when there is nothing any more', () {
    testApp('the plan ends', (tester, app) async {
      final play = FakePlay(app)..payers[familyId] = 'ayse';
      app.settings.set(_shown, 'yes').ignore();
      await app.open(tester);
      await tester.settle();
      expect(play.proofs, [
        {'familyId': familyId, 'purchase': null},
      ]);
      expect(app.read(familyNowProvider)?.plan, FamilyPlan.free);

      // Said once.
      await app.wait(tester, app.read(paymentProvider.notifier).check());
      expect(play.proofs, hasLength(1));
    });

    testApp('it is said again when nobody heard it', (tester, app) async {
      final play = FakePlay(app)..payers[familyId] = 'ayse';
      app.settings.set(_shown, 'yes').ignore();
      app.setOnline(false);
      await app.open(tester);
      await tester.settle();
      expect(app.settings[_shown], isNotNull);
      app.setOnline(true);
      await tester.settle();
      expect(play.proofs, [
        {'familyId': familyId, 'purchase': null},
      ]);
      expect(app.settings[_shown], isNull);
    });

    testApp('a phone that never had anything does not say so', (
      tester,
      app,
    ) async {
      // Her other phone, with another Google account.
      final play = FakePlay(app)..payers[familyId] = 'ayse';
      await app.open(tester);
      await tester.settle();
      expect(play.proofs, isEmpty);
      expect(app.read(familyNowProvider)?.plan, FamilyPlan.plus);
    });

    testApp('no answer of Google Play is not "nothing"', (tester, app) async {
      final play = FakePlay(app)
        ..payers[familyId] = 'ayse'
        ..isSilent = true;
      app.settings.set(_shown, 'yes').ignore();
      await app.open(tester);
      await tester.settle();
      expect(play.proofs, isEmpty);
      expect(app.settings[_shown], isNotNull);
      expect(app.read(familyNowProvider)?.plan, FamilyPlan.plus);
    });
  });

  group('in two families', () {
    testApp('it goes where the buyer has moved it', (tester, app) async {
      joinOther(app);
      final play = FakePlay(app)
        ..has = Paid(purchaseFor(familyId, isConfirmed: true))
        ..payers[otherId] = 'ayse-demir';
      await app.open(tester);
      await tester.settle();
      expect(play.proofs.single['familyId'], otherId);
      expect(play.payers, {otherId: 'ayse-demir'});
    });

    testApp('a new one goes where it was bought', (tester, app) async {
      joinOther(app);
      final play = FakePlay(app)
        ..has = Paid(purchaseFor(otherId))
        ..payers[familyId] = 'ayse';
      await app.open(tester);
      await tester.settle();
      expect(play.proofs.single['familyId'], otherId);
    });

    testApp('nothing is said while it is unclear where it belongs', (
      tester,
      app,
    ) async {
      joinOther(app);
      final play = FakePlay(app)..isPaidFor(otherId);
      app.server.on('GET $familyPath/plan', (_) => throw const FakePage(503));
      await app.open(tester);
      await tester.settle();
      expect(play.proofs, isEmpty);
    });
  });

  testApp('money that arrives late counts at once', (tester, app) async {
    final play = FakePlay(app)..has = const PaymentWaits();
    await app.open(tester);
    await tester.settle();
    expect(play.proofs, isEmpty);
    expect(app.read(paymentProvider), isA<MoneyOnItsWay>());
    play.arrive();
    await tester.settle();
    expect(play.confirmed, ['token-1']);
    expect(app.read(familyNowProvider)?.plan, FamilyPlan.plus);
  });

  testApp('the phone of a child asks Google Play nothing', me: 'zeynep', (
    tester,
    app,
  ) async {
    final play = FakePlay(app)..has = Paid(purchaseFor(familyId));
    app.server.answer('GET $familyPath', familyJson(me: 'zeynep'));
    await app.open(tester);
    await tester.settle();
    expect(play.proofs, isEmpty);
  });
}
