import 'dart:async';
import 'dart:convert';

import 'package:clock/clock.dart';

import '../support/app.dart';

void main() {
  const second = Duration(seconds: 1);
  const ask = 'GET /me/licence';
  final ended = licenceJson(state: 'ended', until: ago(second));

  LicenceState? now(TestApp app) => app.read(licenceProvider)?.state;

  void know(TestApp app, Json licence) =>
      app.settings.set('user.licence', jsonEncode(licence));

  /// A page of the family that the server refuses.
  void ask402(TestApp app) {
    app.server.on(
      'GET $familyPath/feed',
      (_) => throw const FakeError(402, 'licence_required'),
    );
    app.read(apiProvider).sendNow('GET', '$familyPath/feed').ignore();
  }

  testData('it is known from the first frame on', (time, app) {
    know(app, ended);
    app.setOnline(false);
    expect(now(app), LicenceState.ended);
    expect(app.read(isClosedProvider), isTrue);
  });

  testData('nobody is locked out before the server has said a word', (
    time,
    app,
  ) {
    app.setOnline(false);
    expect(app.read(licenceProvider), isNull);
    expect(app.read(isClosedProvider), isFalse);
  });

  testData('a phone without internet never closes by itself', (time, app) {
    know(app, licenceJson());
    app
      ..setOnline(false)
      ..container.listen(licenceProvider, (_, _) {});
    time.elapse(const Duration(days: 30));
    expect(clock.now().isAfter(app.read(licenceProvider)!.until!), isTrue);
    expect(app.read(isClosedProvider), isFalse);
    expect(app.read(licenceProvider)!.comingEnd, isNull);
  });

  testData('it closes when the server refuses and says why', (time, app) {
    know(app, licenceJson());
    app.container.listen(licenceProvider, (_, _) {});
    app.server.answer(ask, ended);
    ask402(app);
    time.elapse(second);
    expect(now(app), LicenceState.ended);
    expect(app.settings['user.licence'], contains('ended'));
  });

  testData('a late refusal after paying closes nothing', (time, app) {
    know(app, paidLicenceJson());
    final seen = <LicenceState?>[];
    app.container.listen(licenceProvider, (_, l) => seen.add(l?.state));
    app.server.answer(ask, paidLicenceJson());
    ask402(app);
    time.elapse(second);
    expect(now(app), LicenceState.active);
    expect(seen, isNot(contains(LicenceState.ended)));
  });

  testData('refused, and then no answer any more: it closes', (time, app) {
    know(app, licenceJson());
    app.container.listen(licenceProvider, (_, _) {});
    app.server.on(ask, (_) => throw const FakePage(502));
    ask402(app);
    time.elapse(second * 30);
    expect(now(app), LicenceState.ended);
  });

  testData('open again: the phone itself hears of it, and only once', (
    time,
    app,
  ) {
    int synced() => app.phone.core.calls.where((c) => c == 'syncNow').length;
    void take(Json licence) {
      unawaited(
        app.read(licenceProvider.notifier).take(Licence.fromJson(licence)),
      );
      time.elapse(second);
    }

    know(app, ended);
    app.container.listen(licenceProvider, (_, _) {});
    take(ended);
    expect(synced(), 0);
    // The answer to the purchase, and the same over the live connection.
    take(paidLicenceJson());
    take(paidLicenceJson());
    expect(synced(), 1);
    take({...paidLicenceJson(), 'renews': false});
    expect(synced(), 1);
    take(ended);
    take(paidYearJson());
    expect(synced(), 2);
  });

  testData('nothing is opened when it was never closed', (time, app) {
    know(app, licenceJson());
    app.container.listen(licenceProvider, (_, _) {});
    unawaited(
      app
          .read(licenceProvider.notifier)
          .take(Licence.fromJson(paidLicenceJson())),
    );
    time.elapse(second);
    expect(app.phone.core.calls, isNot(contains('syncNow')));
  });

  testData('a word this version does not know locks nobody out', (time, app) {
    know(app, licenceJson(state: 'given'));
    expect(app.read(isClosedProvider), isFalse);
  });

  testData('only the last days of a single year offer the next', (time, app) {
    bool offers(Json licence) => Licence.fromJson(licence).isYearNearlyOver;
    expect(offers(paidYearJson(until: '2027-01-01T20:00:00.000Z')), isTrue);
    expect(offers(paidYearJson(until: '2027-01-03T20:00:00.000Z')), isFalse);
    expect(offers(paidYearJson(until: ago(second))), isFalse);
    final cancelled = {
      ...paidLicenceJson(renews: false),
      'until': '2027-01-01T20:00:00.000Z',
    };
    expect(offers(cancelled), isFalse);
  });

  testData('what is broken on the phone counts as unknown', (time, app) {
    app.settings.set('user.licence', '{"state":');
    expect(app.read(licenceProvider), isNull);
  });
}
