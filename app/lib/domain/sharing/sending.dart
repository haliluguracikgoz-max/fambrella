import 'package:fambrella/core/native/native.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// What keeps the position of this phone from the family, whatever I have chosen.
enum SendingProblem {
  permission,

  /// It is only allowed while the app is open.
  background,

  /// Location is switched off in the phone.
  phone,

  /// The protection is switched off on this phone.
  protection;

  /// Nobody sees me at this moment, also while I use the app.
  bool get isSilent => this != background;
}

/// Null when nothing stands in the way, and as long as we do not know.
final sendingProblemProvider = Provider<SendingProblem?>((ref) {
  if (ref.watch(protectionPausedProvider).valueOrNull ?? false) {
    return SendingProblem.protection;
  }
  return switch (ref.watch(trackingStateProvider).valueOrNull?.reason) {
    PauseReason.permission => SendingProblem.permission,
    PauseReason.backgroundPermission => SendingProblem.background,
    PauseReason.locationOff => SendingProblem.phone,
    PauseReason.service || null => null,
  };
});
