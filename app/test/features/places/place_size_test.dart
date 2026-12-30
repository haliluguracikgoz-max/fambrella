import 'package:fambrella/features/places/data/place_size.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const lat = 41.0;

  test('the slider goes from the smallest to the largest place', () {
    expect(PlaceSize.positionOf(100), 0);
    expect(PlaceSize.positionOf(1000), closeTo(1, 1e-9));
    // Twice as large is always the same way on the slider.
    expect(
      PlaceSize.positionOf(200) - PlaceSize.positionOf(100),
      closeTo(PlaceSize.positionOf(1000) - PlaceSize.positionOf(500), 1e-9),
    );
  });

  test('a finger anywhere finds the nearest step', () {
    for (final metres in PlaceSize.steps) {
      expect(PlaceSize.stepAt(PlaceSize.positionOf(metres)), metres);
    }
    expect(PlaceSize.stepAt(-0.4), 100);
    expect(PlaceSize.stepAt(1.7), 1000);
  });

  test('one step up and down ends at the ends', () {
    expect(PlaceSize.beside(150, larger: true), 200);
    expect(PlaceSize.beside(150, larger: false), 100);
    expect(PlaceSize.beside(100, larger: false), 100);
    expect(PlaceSize.beside(1000, larger: true), 1000);
    // A size of an older version of the app.
    expect(PlaceSize.beside(170, larger: true), 200);
  });

  test('the ring starts with 75 pixels and stays between 60 and 110', () {
    final zoom = PlaceSize.zoomFor(150, lat);
    expect(PlaceSize.pixels(150, lat, zoom), closeTo(75, 1e-6));

    // One step up or down fits without moving the map.
    expect(PlaceSize.zoomAfter(200, lat, zoom), isNull);
    // Two do not: the map goes away until the ring fits, no further.
    final after = PlaceSize.zoomAfter(300, lat, zoom)!;
    expect(after, lessThan(zoom));
    expect(PlaceSize.pixels(300, lat, after), closeTo(110, 1e-6));
    // Back again it comes closer.
    final back = PlaceSize.zoomAfter(150, lat, after)!;
    expect(back, greaterThan(after));
    expect(PlaceSize.pixels(150, lat, back), closeTo(60, 1e-6));
  });

  test('from far away nobody can say that it is right here', () {
    expect(PlaceSize.isTooFarAway(150, lat, 12), isTrue);
    expect(
      PlaceSize.isTooFarAway(150, lat, PlaceSize.zoomFor(150, lat)),
      isFalse,
    );
  });
}
