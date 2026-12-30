import 'package:clock/clock.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// When the screen was last touched.
///
/// A tablet with the map on the kitchen wall must not keep the phones of the whole
/// family awake: whatever costs other phones battery goes on only while somebody is
/// really here. Listeners hear when somebody comes back after [away].
class LastTouch extends ChangeNotifier {
  LastTouch() : _at = clock.now();

  static const away = Duration(minutes: 5);

  DateTime _at;

  bool get isHere => clock.now().difference(_at) < away;

  /// Called by the app for every finger, and when the app comes to the front.
  void now() {
    final wasHere = isHere;
    _at = clock.now();
    if (!wasHere) notifyListeners();
  }
}

final lastTouchProvider = Provider<LastTouch>((ref) {
  final touch = LastTouch();
  ref.onDispose(touch.dispose);
  return touch;
});
