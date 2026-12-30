import 'package:fb_location/fb_location.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('a position without the optional parts is read', () {
    final p = LocPoint.fromJson({
      'at': '2026-12-30T09:00:00.000Z',
      'lat': 41,
      'lng': 29.02,
      'accuracy': 12,
      'speed': null,
      'motion': 'walking',
      'source': 'manual',
    });
    expect(p.lat, 41.0);
    expect(p.speed, isNull);
    expect('$p', isNot(contains('41')));
  });

  test('an unknown mode counts as off', () {
    expect(TrackingState.fromJson({'mode': 'new'}).mode, TrackingMode.off);
    expect(
      TrackingState.fromJson({'mode': 'paused', 'reason': 'locationOff'}),
      const TrackingState(
        TrackingMode.paused,
        reason: PauseReason.locationOff,
      ),
    );
  });

  test('whoever allows only the approximate location is told so', () {
    final json = {'mode': 'still', 'reason': null, 'approximate': true};
    expect(TrackingState.fromJson(json).approximate, isTrue);
    expect(
      TrackingState.fromJson(json),
      isNot(const TrackingState(TrackingMode.still)),
    );
  });
}
