import 'dart:async';

import 'package:flutter_test/flutter_test.dart';

/// Runs around every test file below this folder.
Future<void> testExecutable(FutureOr<void> Function() testMain) async {
  // A tap that hits something else is a mistake in the screen, not a warning.
  WidgetController.hitTestWarningShouldBeFatal = true;
  await testMain();
}
