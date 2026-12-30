import 'package:flutter/material.dart';

import '../../support/app.dart';

/// Who wants to hear what, as the server says it.
Json alertsJson({
  Map<String, Map<String, (bool, bool)>> mine = const {},
  Map<String, Map<String, (bool, bool)>> aboutMe = const {},
}) {
  List<Json> list(
    Map<String, Map<String, (bool, bool)>> all,
    String person,
  ) => [
    for (final MapEntry(key: placeId, value: people) in all.entries)
      for (final MapEntry(key: id, value: (arrive, leave)) in people.entries)
        {'placeId': placeId, person: id, 'onArrive': arrive, 'onLeave': leave},
  ];
  return {
    'items': list(mine, 'memberId'),
    'aboutMe': list(aboutMe, 'fromMemberId'),
  };
}

/// What `PUT …/alerts` got, by person.
Map<String, (bool, bool)> wishesIn(FakeRequest request) => Map.fromEntries(
  (request.body! as Json).list(
    'items',
    (item) => MapEntry(item.str('memberId'), (
      item.flag('onArrive'),
      item.flag('onLeave'),
    )),
  ),
);

extension PlacesServer on FakeServer {
  /// The alerts of the picture `places/place`.
  void knowsPlaces({Json? alerts}) {
    answer('GET $familyPath/places/alerts', alerts ?? alertsJson());
  }

  /// Keeps what the app creates and changes, like the real one.
  void keepsPlaces([List<Json>? some]) {
    final places = <Json>[
      ...some ??
          [for (final place in placesJson().list('items', (one) => one)) place],
    ];
    on('GET $familyPath/places', (_) => listToJson([...places]));
    on('POST $familyPath/places', (request) {
      final place = {...request.body! as Json, 'createdBy': 'ayse'};
      places
        ..removeWhere((one) => one['id'] == place['id'])
        ..add(place);
      return place;
    });
    for (final place in [...places]) {
      final path = '$familyPath/places/${place['id']}';
      on('PATCH $path', (request) {
        final i = places.indexWhere((one) => one['id'] == place['id']);
        return places[i] = {...places[i], ...request.body! as Json};
      });
      on('DELETE $path', (_) {
        places.removeWhere((one) => one['id'] == place['id']);
        return null;
      });
    }
  }
}

/// A map that cannot be loaded: no connection, or our own server is down.
class BrokenMap extends StatefulWidget {
  const BrokenMap(this.setup, {super.key});

  final MapSetup setup;

  static final instead = mapBuilderProvider.overrideWithValue(BrokenMap.new);

  @override
  State<BrokenMap> createState() => _BrokenMapState();
}

class _BrokenMapState extends State<BrokenMap> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback(
      (_) => widget.setup.controller?.hasFailed.value = true,
    );
  }

  @override
  Widget build(BuildContext context) =>
      ColoredBox(color: context.colors.ground);
}
