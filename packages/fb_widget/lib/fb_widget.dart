/// Home-screen widgets. They are drawn natively from the last configuration.
library;

import 'package:flutter/services.dart';

/// The native widgets. See `docs/NATIVE.md`.
class FbWidget {
  FbWidget._();

  static final FbWidget instance = FbWidget._();

  static const _methods = MethodChannel('online.fambrella/widget');

  /// Draws all widgets again.
  Future<void> refresh() => _methods.invokeMethod<void>('refresh');
}
