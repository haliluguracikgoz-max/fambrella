import 'dart:typed_data';

import 'package:fambrella/core/map/real_map.dart';
import 'package:fambrella/features/places/ui/place_mark.dart';
import 'package:flutter/widgets.dart';
import 'package:maplibre_gl/maplibre_gl.dart' as ml;

import '../../support/app.dart';
import '../../support/fake_map.dart';
import 'places.dart';

/// The other tests choose on the drawn map. On a phone the streets move by themselves,
/// and the page only hears where they are.
void main() {
  const post = 'POST $familyPath/places';

  Future<FakeNativeMap> choose(
    WidgetTester tester,
    TestApp app, {
    bool loads = true,
  }) async {
    final maps = FakeNativeMap.install();
    app.server
      ..knowsPlaces()
      ..keepsPlaces([]);
    app.replace.addAll([
      mapBuilderProvider.overrideWithValue(RealMap.new),
      drawMarkerProvider.overrideWithValue(
        (_, _) => Future.value(Uint8List(0)),
      ),
    ]);
    await app.open(tester, path: '/places');
    await tester.settle();
    await tester.tap(find.text('Okul'));
    await tester.settle();
    final map = maps.last;
    if (loads) {
      map.loadStyle();
      await tester.settle();
    }
    return map;
  }

  testApp('what lies under the pin is saved', (tester, app) async {
    final map = await choose(tester, app);
    final screen = tester.getSize(find.byType(FbMap));
    final pin = tester
        .widgetList<CustomPaint>(find.byType(CustomPaint))
        .map((paint) => paint.painter)
        .whereType<PlaceMark>()
        .single
        .middle;

    // A finger pulls, and the native map says where it has gone.
    final finger = await tester.startGesture(const Offset(180, 250));
    await finger.moveBy(const Offset(-60, 40));
    final before = map.camera;
    map.go(
      ml.CameraPosition(
        target: ml.LatLng(
          before.target.latitude + 0.0021,
          before.target.longitude + 0.0034,
        ),
        zoom: before.zoom + 0.4,
      ),
    );
    await finger.up();
    await tester.settle();
    final under = map.view(screen).pointAt(pin);

    await tester.tap(find.text('Burası'));
    await tester.settle();
    final body = app.server.called(post).single.body! as Json;
    final saved = GeoPoint(body.number('lat'), body.number('lng'));
    expect(saved.distanceTo(under), lessThan(1));
    expect(
      saved.distanceTo(positions['ayse']!),
      greaterThan(200),
      reason: 'The map was moved',
    );
  });

  testApp('without streets nothing is saved that nobody has seen', (
    tester,
    app,
  ) async {
    await choose(tester, app, loads: false);
    expect(find.text(app.l10n.placesMapFailed), findsNothing);
    await tester.pump(const Duration(seconds: 11));
    await tester.settle();
    expect(find.text(app.l10n.placesMapFailed), findsOneWidget);
    await tester.tap(find.text('Burası'));
    await tester.settle();
    expect(app.server.called(post), isEmpty);

    // Whoever says "Buradayım" knows where that is.
    const cafe = GeoPoint(41.0301, 29.0221);
    app.phone.location.position = LocPoint(
      at: shotTime,
      lat: cafe.lat,
      lng: cafe.lng,
      accuracy: 12,
      source: 'manual',
    );
    await tester.tap(find.text('Buradayım'));
    await tester.settle();
    await tester.tap(find.text('Burası'));
    await tester.settle();
    final body = app.server.called(post).single.body! as Json;
    final saved = GeoPoint(body.number('lat'), body.number('lng'));
    expect(saved, cafe);
  });
}
