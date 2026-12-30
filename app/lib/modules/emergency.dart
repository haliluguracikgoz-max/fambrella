import 'dart:async';

import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/domain/checkins/checkins.dart';
import 'package:fambrella/domain/licence/licence.dart';
import 'package:fambrella/modules/links.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

/// Whether an SOS from this phone reaches anybody. False only where emergencies need a
/// licence too, and this person has none. An SOS from before goes on to its end all the
/// same, and whoever is in danger has to find the way back to it.
final canCallForHelpProvider = Provider<bool>((ref) {
  if (ref.watch(licenceProvider)?.hasAlarms ?? true) return true;
  final own = ref.watch(ownSosProvider).valueOrNull;
  return own != null && own.stage != SosStage.ended;
});

/// Starts an SOS from this phone and opens its page. Works without internet; the
/// native side does the work and goes on when the app is closed. Where nobody would hear
/// it, it opens the page with the emergency number.
Future<void> startSos(
  BuildContext context,
  WidgetRef ref, {
  SosKind kind = SosKind.sos,
  String? note,
}) async {
  final router = GoRouter.of(context);
  if (!ref.read(canCallForHelpProvider)) return router.go(Links.emergency);
  try {
    final id = await ref.read(fbAlertProvider).startSos(kind: kind, note: note);
    // The page with the button becomes the page of the SOS by itself.
    if (router.state.uri.path == Links.emergency) return;
    // check:ignore the own help comes first
    unawaited(router.push(Links.sos(id)));
  } on Exception {
    // check:ignore never leave somebody in need with nothing: the page with the number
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
    // check:ignore the own help comes first
    unawaited(router.push(Links.sos(sosId)));
  } on Exception {
    // check:ignore the same
    router.go(Links.emergency);
  }
  return false;
}
