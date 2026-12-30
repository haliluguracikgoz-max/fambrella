import 'package:fambrella/domain/health/health.dart';

import '../../support/app.dart';
import '../health/health_samples.dart';
import 'simple_samples.dart';

void main() {
  const page = '/simple/health';

  Future<void> open(WidgetTester tester, TestApp app) async {
    await app.open(tester, path: page);
    await tester.settle();
  }

  testApp('the ordinary address leads to the large card', me: 'nermin', (
    tester,
    app,
  ) async {
    bigButtons(app);
    CardServer(app, me: 'nermin', card: nerminsCard());
    await app.open(tester, path: Links.simple);
    app.router.go(Links.health);
    await tester.settle();
    expect(app.path, page);
    for (final words in [
      'Sağlık kartın',
      'Kan grubu',
      '3 Nisan 1948',
      'Penisilin',
      'Fındık',
      'Yüksek tansiyon',
      'Tansiyon ilacı',
      'Sol kulağım az duyar',
    ]) {
      expect(find.textContaining(words), findsOne, reason: words);
    }
    expect(find.textContaining('Rh+'), findsOne);
    expect(
      find.byType(FbRow),
      findsNothing,
      reason: 'It is there to be read, nothing changes by a wrong tap',
    );
  });

  testApp('what somebody keeps off the card is not on it', me: 'nermin', (
    tester,
    app,
  ) async {
    bigButtons(app);
    CardServer(
      app,
      me: 'nermin',
      card: {...nerminsCard(), 'includeMeds': false},
    );
    await open(tester, app);
    expect(find.textContaining('Penisilin'), findsOne);
    expect(find.text('İlaçlar'), findsNothing);
    expect(find.textContaining('Tansiyon ilacı'), findsNothing);
  });

  testApp('with nothing on it, it says so', me: 'nermin', (tester, app) async {
    bigButtons(app);
    CardServer(app, me: 'nermin', card: emptyCardJson());
    await open(tester, app);
    expect(find.text('Kartta henüz bilgi yok'), findsOne);
    expect(find.text('Geri').hitTestable(), findsOne);
  });

  testApp('what waits for a yes leads to the question', me: 'nermin', (
    tester,
    app,
  ) async {
    bigButtons(app);
    CardServer(
      app,
      me: 'nermin',
      hasAgreed: false,
      card: {
        ...emptyCardJson(),
        'asked': askedJson(by: 'ayse', what: 'card'),
      },
    ).onceAgreed = nerminsCard();
    await open(tester, app);
    expect(find.textContaining('Penisilin'), findsNothing);
    await tester.tap(find.byType(HealthAskedRow));
    await tester.settle();
    expect(app.path, Links.healthConsent);
    // It takes no touch for a moment after it has appeared.
    await tester.settle();
    await tester.tap(find.text(app.l10n.healthAgree));
    await tester.settle();
    expect(app.path, page);
    expect(find.textContaining('Penisilin'), findsOne);
    expect(find.byType(HealthAskedRow), findsNothing);
  });

  testApp('when it cannot be read it can be tried again', me: 'nermin', (
    tester,
    app,
  ) async {
    bigButtons(app);
    final server = CardServer(app, me: 'nermin', card: nerminsCard());
    app.server.on(
      'GET ${server.path}',
      (_) => throw const FakeError(500, 'internal'),
    );
    await open(tester, app);
    expect(find.byType(FbErrorState), findsOne);
    app.server.on('GET ${server.path}', (_) => server.card);
    await tester.tap(find.text(app.l10n.coreRetry));
    await tester.settle();
    expect(find.textContaining('Penisilin'), findsOne);
  });
}
