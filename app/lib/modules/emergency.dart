import 'dart:async';

import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/domain/checkins/checkins.dart';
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
    // The page with the button becomes the page of the SOS by itself.
    if (router.state.uri.path == Links.emergency) return;
    unawaited(router.push(Links.sos(id)));
  } on Exception {
    // Never leave somebody in need with nothing: the page with the emergency call.
    router.go(Links.emergency);
  }
}

/// "Yardım lazım" as the answer to a question. Alarms the close contacts, and when they
/// cannot be told this way it becomes an SOS and opens its page. The button waits for it,
/// eight seconds at most. True when the server has it, so that the page of the question
/// can go on.
Future<bool> callForHelp(
  BuildContext context,
  WidgetRef ref,
  String checkinId,
) async {
  final router = GoRouter.of(context);
  try {
    final sosId = await ref.read(checkinActionsProvider).callForHelp(checkinId);
    if (sosId == null) return true;
    unawaited(router.push(Links.sos(sosId)));
  } on Exception {
    router.go(Links.emergency);
  }
  return false;
}
