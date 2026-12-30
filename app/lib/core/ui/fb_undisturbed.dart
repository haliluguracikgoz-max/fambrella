import 'package:flutter/foundation.dart';

/// What nothing may interrupt by itself: a finger on a button that has to be held, and
/// the question whether somebody needs help. A page that opens takes the finger off, and
/// hides the answer. Whatever nobody has tapped on waits until [isOver].
abstract final class FbUndisturbed {
  static final _running = ValueNotifier(0);

  /// Tells when something begins or ends, also in the middle of a frame.
  static Listenable get changes => _running;

  static bool get isOver => _running.value == 0;

  static void begin() => _running.value++;

  static void end() => _running.value--;

  /// Until [work] is done.
  static Future<T> during<T>(Future<T> Function() work) async {
    begin();
    try {
      return await work();
    } finally {
      end();
    }
  }
}
