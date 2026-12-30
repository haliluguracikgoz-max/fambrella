import 'dart:async';
import 'dart:ui' show Size;

import 'package:fambrella/features/feed/data/feed_providers.dart';

import '../../support/app.dart';
import 'feed_samples.dart';

void main() {
  shotGroup('feed', columns: 6);
  shotScreen('feed', 'day', '/feed', prepare: (app) => teachFeed(app, evening));
  shotScreen(
    'feed',
    'everything',
    '/feed',
    looks: [
      for (final look in [Look.tr, Look.trDark, Look.en, Look.ar])
        look.copyWith(size: const Size(360, 1960)),
    ],
    prepare: (app) => teachFeed(app, oneOfEach),
  );
  shotScreen(
    'feed',
    'long',
    '/feed',
    looks: const [Look.tr, Look.trLarge, Look.trHuge],
    prepare: (app) {
      app.server.answer(
        'GET $familyPath',
        familyJson(
          change: {
            'nermin': {'displayName': 'Büyükanneannem Nermin'},
          },
        ),
      );
      teachFeed(app, longLines);
    },
  );
  shotScreen(
    'feed',
    'nothing',
    '/feed',
    prepare: (app) {
      app.server.answer('GET $familyPath/places', listToJson([]));
      teachFeed(app, []);
    },
  );
  shotScreen(
    'feed',
    'one person',
    '/feed?member=zeynep',
    looks: const [Look.tr, Look.ar, Look.trHuge],
    prepare: (app) => teachFeed(app, evening),
  );
  shotScreen(
    'feed',
    'nothing about one',
    '/feed?member=kemal',
    looks: const [Look.tr, Look.deLarge],
    prepare: (app) => teachFeed(app, evening),
  );
  shotScreen(
    'feed',
    'choosing',
    '/feed',
    looks: const [Look.tr, Look.trDark],
    prepare: (app) => teachFeed(app, evening),
    act: (tester, _) => tester.tap(find.byType(FbAvatarStack).first),
  );
  shotScreen(
    'feed',
    'earlier',
    '/feed',
    looks: const [Look.tr],
    prepare: (app) => teachFeed(app, [
      ...visits('Ev', ['mehmet'], (18, 12), kind: 'home', day: 29),
      ...visits('Okul', ['can'], (8, 12), kind: 'school', day: 28),
    ]),
  );
  shotScreen(
    'feed',
    'offline',
    '/feed',
    looks: const [Look.tr],
    prepare: (app) => app.server.isOffline = true,
  );
  shotScreen(
    'feed',
    'saved',
    '/feed',
    looks: const [Look.tr],
    prepare: (app) => teachFeed(app, evening),
    act: (_, app) async {
      app.setOnline(false);
      unawaited(app.read(newestFeedProvider(null).notifier).refresh());
    },
  );
  shotScreen(
    'feed',
    'loading',
    '/feed',
    looks: const [Look.tr],
    prepare: (app) => app.server.on(
      'GET $familyPath/feed',
      (_) => Completer<Object?>().future,
    ),
  );
}
