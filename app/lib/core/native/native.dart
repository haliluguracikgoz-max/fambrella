/// The native side: what works while the app is closed. See `docs/NATIVE.md`.
///
/// Screens never touch `FbCore.instance` and the others, they ask these providers, so
/// that tests and pictures can put the fakes of `test/support/fake_native.dart` there.
library;

import 'package:fb_alert/fb_alert.dart';
import 'package:fb_core/fb_core.dart';
import 'package:fb_location/fb_location.dart';
import 'package:fb_wear/fb_wear.dart';
import 'package:fb_widget/fb_widget.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

export 'package:fb_alert/fb_alert.dart';
export 'package:fb_core/fb_core.dart';
export 'package:fb_location/fb_location.dart';
export 'package:fb_wear/fb_wear.dart';
export 'package:fb_widget/fb_widget.dart';

/// Credentials, the permanent connection, notifications, permissions.
final fbCoreProvider = Provider<FbCore>((ref) => FbCore.instance);

/// The location worker.
final fbLocationProvider = Provider<FbLocation>((ref) => FbLocation.instance);

/// SOS, siren, emergency call, crash countdown.
final fbAlertProvider = Provider<FbAlert>((ref) => FbAlert.instance);

/// Home-screen widgets.
final fbWidgetProvider = Provider<FbWidget>((ref) => FbWidget.instance);

/// The watch.
final fbWearProvider = Provider<FbWear>((ref) => FbWear.instance);

// What screens usually want to watch. Use `valueOrNull`: null means that we do not
// know, and then nothing is claimed.

/// The permanent connection of this phone, for the offline banner and "Koruma
/// durumu".
final linkStateProvider = StreamProvider<LinkState>(
  (ref) => ref.watch(fbCoreProvider).link,
);

/// Whether the person has stopped the protection on this phone.
final protectionPausedProvider = StreamProvider<bool>(
  (ref) => ref.watch(fbCoreProvider).paused,
);

/// What the phone allows us to do right now. Follows changes in the settings.
final protectionProvider = StreamProvider<Map<Guard, GuardState>>((ref) async* {
  final core = ref.watch(fbCoreProvider);
  yield await core.protection();
  await for (final event in core.events) {
    if (event is ProtectionChanged) yield event.protection;
  }
});

/// What the location worker is doing.
final trackingStateProvider = StreamProvider<TrackingState>(
  (ref) => ref.watch(fbLocationProvider).state,
);

/// The SOS that is running from this phone, or null.
final ownSosProvider = StreamProvider<SosProgress?>(
  (ref) => ref.watch(fbAlertProvider).sos,
);

/// For the call button of every emergency screen.
final emergencyNumberProvider = FutureProvider<String>((ref) async {
  try {
    return await ref.watch(fbAlertProvider).emergencyNumber();
  } on Exception {
    return '112';
  }
});

/// For calls that only help the native side: the screen goes on without them.
Future<void> quietly(Future<void> Function() call) async {
  try {
    await call();
  } on Exception {
    return;
  }
}
