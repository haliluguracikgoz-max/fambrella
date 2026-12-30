import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

void main() {
  const school = GeoPoint(41.0025, 29.0447);
  const home = GeoPoint(40.9836, 29.0268);

  testWidgets('the map says where it looks, whoever moves it', (tester) async {
    final controller = FbMapController();
    addTearDown(controller.dispose);
    late StateSetter change;
    var padding = EdgeInsets.zero;
    await pumpFb(
      tester,
      (_) => ProviderScope(
        child: StatefulBuilder(
          builder: (_, set) {
            change = set;
            return FbMap(
              controller: controller,
              camera: const MapAt(school, zoom: 14),
              padding: padding,
              items: const [],
            );
          },
        ),
      ),
    );
    void expectAt(GeoPoint point, double zoom) {
      expect(controller.zoom.value, zoom);
      expect(controller.center.value!.distanceTo(point), lessThan(0.1));
    }

    // At the start.
    expectAt(school, 14);

    // From outside.
    controller.move(const MapAt(home, zoom: 16));
    await tester.pump();
    expectAt(home, 16);

    // A sheet covers more of it: it looks at the same point in the new middle.
    change(() => padding = const EdgeInsets.only(bottom: 300));
    await tester.pump();
    expectAt(home, 16);

    // Under a finger that pulls it by 100 pixels. The first ones only tell that it is no
    // tap.
    await tester.dragFrom(const Offset(200, 200), const Offset(100, 0));
    await tester.pump();
    expect(controller.zoom.value, 16);
    expect(controller.center.value!.lng, lessThan(home.lng));
    expect(
      home.distanceTo(controller.center.value!) /
          Mercator.metresPerPixel(home.lat, 16),
      inInclusiveRange(60, 100.1),
    );
  });
}
