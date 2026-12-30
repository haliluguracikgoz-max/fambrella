/// The link between phone and watch. It works natively without the app.
library;

import 'package:flutter/services.dart';

/// Whether there is a watch we can use.
enum WatchState {
  /// No watch is paired, or the phone has no Google services.
  none,

  /// A watch is paired but Fambrella is not installed on it.
  appMissing,

  /// The watch app is there and in reach.
  connected,
}

/// The native watch link. See `docs/NATIVE.md`.
class FbWear {
  FbWear._();

  static final FbWear instance = FbWear._();

  static const _methods = MethodChannel('online.fambrella/wear');

  /// Looks for a watch now.
  Future<WatchState> state() async =>
      WatchState.values.asNameMap()[await _methods.invokeMethod<String>(
        'state',
      )] ??
      WatchState.none;
}
