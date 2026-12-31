import 'dart:async';

import 'package:fambrella/features/places/data/place_alerts.dart';

import '../../support/app.dart';
import 'places.dart';

void main() {
  const put = 'PUT $familyPath/places/school/alerts';
  const both = Wish(onArrive: true, onLeave: true);
  const second = Duration(seconds: 1);

  /// Everything a page of the school listens to.
  void open(TestApp app) {
    app.container
      ..listen(familyProvider, (_, _) {})
      ..listen(placeAlertsProvider, (_, _) {})
      ..listen(placeWishesProvider('school'), (_, _) {});
  }

  testData('reads what I hear and who hears of me', (time, app) {
    app.server.knowsPlaces(
      alerts: alertsJson(
        mine: {
          'school': {'zeynep': (true, true), 'can': (true, false)},
        },
        aboutMe: {
          'home': {'mehmet': (false, true)},
        },
      ),
    );
    open(app);
    time.elapse(second);
    final alerts = app.read(placeAlertsProvider).value!.value;
    expect(alerts.mine['school'], {
      'zeynep': both,
      'can': const Wish(onArrive: true),
    });
    expect(alerts.mine['home'], isNull);
    expect(alerts.aboutMe, {
      'home': {'mehmet': const Wish(onLeave: true)},
    });
  });

  testData('a tick sends the whole list of this place', (time, app) {
    app.server
      ..knowsPlaces(
        alerts: alertsJson(
          mine: {
            'school': {'zeynep': (true, true), 'can': (true, false)},
            'home': {'kemal': (true, true)},
          },
        ),
      )
      ..on(put, (request) => request.body);
    open(app);
    time.elapse(second);
    final wishes = app.read(placeWishesProvider('school').notifier);
    unawaited(wishes.set('mehmet', const Wish(onLeave: true)));
    // It is shown before anybody has answered.
    expect(
      app.read(placeWishesProvider('school'))!['mehmet'],
      const Wish(onLeave: true),
    );
    time.elapse(second);
    // The last tick of somebody taken away is not worth a line.
    unawaited(wishes.set('can', const Wish()));
    time.elapse(second);

    final calls = app.server.called(put);
    expect(calls, hasLength(2));
    expect(wishesIn(calls.first), {
      'zeynep': (true, true),
      'can': (true, false),
      'mehmet': (false, true),
    });
  });

  testData('quick ticks do not overtake each other', (time, app) {
    final answers = <Completer<Object?>>[];
    app.server
      ..knowsPlaces()
      ..on(put, (_) {
        answers.add(Completer());
        return answers.last.future;
      });
    open(app);
    time.elapse(second);
    final wishes = app.read(placeWishesProvider('school').notifier);
    unawaited(wishes.set('zeynep', const Wish(onArrive: true)));
    time.elapse(second);
    unawaited(wishes.set('zeynep', both));
    unawaited(wishes.set('can', const Wish(onArrive: true)));
    time.elapse(second);
    // The first one is still on its way, so nothing else is sent.
    expect(app.server.called(put), hasLength(1));

    answers.single.complete(listToJson(const []));
    time.elapse(second);
    final calls = app.server.called(put);
    expect(calls, hasLength(2));
    expect(wishesIn(calls.last), {
      'zeynep': (true, true),
      'can': (true, false),
    });
    // Until the server has the last word, the ticks stay as they were made.
    expect(app.read(placeWishesProvider('school')), {
      'zeynep': both,
      'can': const Wish(onArrive: true),
    });

    app.server.knowsPlaces(
      alerts: alertsJson(
        mine: {
          'school': {'zeynep': (true, true), 'can': (true, false)},
        },
      ),
    );
    answers.last.complete(listToJson(const []));
    time.elapse(second);
    expect(app.server.called(put), hasLength(2));
    expect(app.read(placeWishesProvider('school')), isNull);
    expect(app.read(placeAlertsProvider).value!.value.mine['school'], {
      'zeynep': both,
      'can': const Wish(onArrive: true),
    });
  });

  testData('a tick that could not be saved is taken back', (time, app) {
    app.server.knowsPlaces(
      alerts: alertsJson(
        mine: {
          'school': {'zeynep': (true, false)},
        },
      ),
    );
    open(app);
    time.elapse(second);
    app.setOnline(false);
    Object? problem;
    unawaited(
      app
          .read(placeWishesProvider('school').notifier)
          .set('can', both)
          .catchError((Object error) => problem = error),
    );
    time.elapse(const Duration(minutes: 1));
    expect(problem, isA<ApiError>());
    expect(app.read(placeWishesProvider('school')), isNull);
    expect(app.read(placeAlertsProvider).value!.value.mine['school'], {
      'zeynep': const Wish(onArrive: true),
    });
  });

  testData('nobody is sent who has left the family', (time, app) {
    app.server
      ..knowsPlaces(
        alerts: alertsJson(
          mine: {
            'school': {'elif': (true, true), 'can': (true, false)},
          },
        ),
      )
      ..on(put, (request) => request.body);
    open(app);
    time.elapse(second);
    unawaited(
      app.read(placeWishesProvider('school').notifier).set('zeynep', both),
    );
    time.elapse(second);
    expect(wishesIn(app.server.called(put).single).keys, ['can', 'zeynep']);
  });

  testData('leaving the page at once does not lose the tick', (time, app) {
    app.server
      ..knowsPlaces()
      ..on(put, (request) => request.body);
    app.container
      ..listen(familyProvider, (_, _) {})
      ..listen(placeAlertsProvider, (_, _) {});
    final page = app.container.listen(placeWishesProvider('school'), (_, _) {});
    time.elapse(second);
    final wishes = app.read(placeWishesProvider('school').notifier);
    unawaited(wishes.set('zeynep', const Wish(onArrive: true)));
    unawaited(wishes.set('zeynep', both));
    page.close();
    time.elapse(second);
    expect(wishesIn(app.server.called(put).last), {'zeynep': (true, true)});
  });
}
