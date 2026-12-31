import '../../support/app.dart';
import 'trips.dart';

void main() {
  const few = [Look.tr, Look.trDark, Look.trHuge];
  const minute = Duration(minutes: 1);

  shotGroup('trips', columns: 8);

  final yesterday = tripJson(
    id: 'yesterday',
    who: 'ayse',
    place: 'grandparents',
    name: 'Üsküdar',
    kind: 'other',
    followers: ['mehmet', 'nermin'],
    status: 'arrived',
    started: const Duration(hours: 24, minutes: 10),
    ended: const Duration(hours: 23),
  );
  void start(TestApp app) => app.server
    ..trips([yesterday])
    ..answer('POST $familyPath/trips/estimate', {
      'etaAt': ago(-minute * 29),
      'remainingM': 6000,
    });

  final mine = tripJson(
    who: 'ayse',
    place: null,
    name: 'Kuzguncuk',
    kind: 'other',
    at: const GeoPoint(41.0357, 29.0301),
    followers: ['nermin', 'mehmet'],
  );
  const myWay = [
    GeoPoint(41.0861, 29.0074),
    GeoPoint(41.0847, 29.0105),
    GeoPoint(41.0812, 29.0131),
    GeoPoint(41.0777, 29.0128),
  ];
  void Function(TestApp) myTrip([Json more = const {}]) =>
      (app) => app.server.trips([
        {...mine, ...more},
      ], way: myWay);
  void Function(TestApp) his([Json more = const {}]) =>
      (app) => app.server.trips([
        {...tripJson(remaining: 8000), ...more},
      ]);

  Json late(String who) => {
    'status': 'late',
    'awaitedAt': ago(minute * (who == 'ayse' ? 17 : 25)),
    'checkinId': 'question',
  };
  Json question(String who, Duration asked) => checkinJson(
    kind: 'trip_late',
    from: const [],
    to: who,
    asked: asked,
    first: const ['ayse', 'zeynep'],
  );

  shotScreen('trips', 'start', Links.setOff(), prepare: start);
  shotScreen('trips', 'start-first', Links.setOff(), looks: few);
  shotScreen(
    'trips',
    'start-many',
    Links.setOff(),
    looks: few,
    prepare: (app) {
      start(app);
      app.server
        ..answer('GET $familyPath', familyJson(who: largeFamily))
        ..answer('GET $familyPath/shares', sharesJson(who: largeFamily));
    },
  );

  shotScreen('trips', 'mine', Links.trip('trip'), prepare: myTrip());
  shotScreen(
    'trips',
    'mine-arrived',
    Links.trip('trip'),
    looks: few,
    prepare: myTrip({'status': 'arrived', 'endedAt': ago(minute)}),
  );
  void lateMine(TestApp app) {
    myTrip(late('ayse'))(app);
    app.server.checkins([question('ayse', minute * 2)]);
  }

  shotScreen(
    'trips',
    'mine-ended',
    Links.trip('trip'),
    looks: const [Look.tr],
    prepare: myTrip({
      'status': 'ended',
      'endedBy': 'traveller',
      'endedAt': ago(minute),
    }),
  );
  shotScreen(
    'trips',
    'mine-late',
    Links.trip('trip'),
    looks: few,
    prepare: lateMine,
  );

  shotScreen('trips', 'follow', Links.trip('trip'), prepare: his());
  shotScreen(
    'trips',
    'follow-silent',
    Links.trip('trip'),
    looks: few,
    prepare: his({'silentSince': ago(minute * 12)}),
  );
  shotScreen(
    'trips',
    'follow-arrived',
    Links.trip('trip'),
    looks: few,
    prepare: his({'status': 'arrived', 'endedAt': ago(minute * 14)}),
  );
  shotScreen(
    'trips',
    'late',
    Links.trip('trip'),
    prepare: (app) {
      his({...late('mehmet'), 'remainingM': 900})(app);
      app.server.checkins([question('mehmet', minute * 10)]);
    },
  );

  shotScreen('trips', 'banner', Links.home, looks: few, prepare: his());
  void two(TestApp app) => app.server.trips([
    tripJson(),
    tripJson(id: 'other', who: 'zeynep', followers: ['ayse']),
  ]);
  shotScreen('trips', 'banner-two', Links.home, looks: few, prepare: two);
  shotScreen(
    'trips',
    'home-lit',
    Links.home,
    looks: few,
    prepare: his(),
    act: (tester, app) async =>
        app.read(litMemberProvider.notifier).light('mehmet'),
  );
  shotScreen(
    'trips',
    'home-mine',
    Links.home,
    looks: few,
    prepare: myTrip(),
    act: (tester, app) async =>
        app.read(litMemberProvider.notifier).light('ayse'),
  );
  shotScreen(
    'trips',
    'home-mine-late',
    Links.home,
    looks: const [
      ...few,
      Look(language: FbLanguage.de, textScale: 2),
    ],
    prepare: lateMine,
    act: (tester, app) async =>
        app.read(litMemberProvider.notifier).light('ayse'),
  );
  shotScreen(
    'trips',
    'banner-list',
    Links.home,
    looks: few,
    prepare: two,
    act: (tester, app) =>
        tester.tap(find.text(app.l10n.tripsManyOnTheWay(n: 2))),
  );
}
