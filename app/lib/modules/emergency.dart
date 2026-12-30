import 'dart:async';

import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/modules/links.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

/// Starts an SOS from this phone and opens its page. Works without internet; the
/// native side does the work and goes on when the app is closed.
Future<void> startSos(
  BuildContext context,
  WidgetRef ref, {
  SosKind kind = SosKind.sos,
  String? note,
}) async {
  final router = GoRouter.of(context);
  try {
    final id = await ref.read(fbAlertProvider).startSos(kind: kind, note: note);
    unawaited(router.push(Links.sos(id)));
  } on Exception {
    // Never leave somebody in need with nothing: the page with the emergency call.
    router.go(Links.emergency);
  }
}
