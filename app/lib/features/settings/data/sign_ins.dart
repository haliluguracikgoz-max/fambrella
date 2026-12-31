import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/modules/modules.dart';

/// So long before the one on this phone a sign-in is still asked about. Whoever got in
/// secretly could otherwise sign this phone out and in again, and theirs would be the
/// older one.
const _before = Duration(days: 30);

/// The newest sign-in on another device that the person has not looked at yet.
final newSignInProvider = Provider.autoDispose<Device?>((ref) {
  final devices = ref.watch(devicesProvider).valueOrNull?.value ?? const [];
  final here = devices.firstWhereOrNull((device) => device.isCurrent);
  if (here == null) return null;
  final known = ref.watch(knownSignInsProvider);
  return devices
      .where(
        (device) =>
            !device.isCurrent &&
            device.signedInAt.isAfter(here.signedInAt.subtract(_before)) &&
            !known.contains(device._signIn),
      )
      .sortedBy((device) => device.signedInAt)
      .lastOrNull;
});

/// The sign-ins of which the person has said "Bendim" on this phone.
final knownSignInsProvider = NotifierProvider<KnownSignIns, Set<String>>(
  KnownSignIns.new,
);

class KnownSignIns extends Notifier<Set<String>> {
  static const _key = 'user.signIns';

  @override
  Set<String> build() {
    ref.watch(accountKeyProvider);
    return {...?ref.watch(settingsStoreProvider)[_key]?.split(' ')};
  }

  void add(Device device) {
    state = {...state, device._signIn};
    unawaited(ref.read(settingsStoreProvider).set(_key, state.join(' ')));
  }
}

extension on Device {
  /// Signing in again on the same phone is a new sign-in.
  String get _signIn => '$id@${timeToJson(signedInAt)}';
}

/// Ends the sign-in on another device. When this returns it has happened, otherwise it
/// throws. Nothing is kept for later.
Future<void> signOutDevice(WidgetRef ref, Device device) async {
  final devices = ref.read(devicesProvider.notifier);
  try {
    await ref.read(apiProvider).sendNow('DELETE', '/me/devices/${device.id}');
  } on ApiError catch (e) {
    // It is out already: only the answer to an earlier try was lost.
    if (!e.isGone) rethrow;
  }
  unawaited(
    devices.change(
      (all) => [
        for (final other in all)
          if (other.id != device.id) other,
      ],
      () async {},
    ),
  );
}

/// Ends the sign-in everywhere but here, with one call: whoever does this may be in a
/// hurry.
Future<void> signOutOthers(WidgetRef ref) async {
  final devices = ref.read(devicesProvider.notifier);
  await ref.read(apiProvider).sendNow('DELETE', '/me/devices');
  unawaited(
    devices.change(
      (all) => [
        for (final device in all)
          if (device.isCurrent) device,
      ],
      () async {},
    ),
  );
}

/// From now on position, battery and signs of life come from [device].
Future<void> makeMainDevice(WidgetRef ref, Device device) async {
  final devices = ref.read(devicesProvider.notifier);
  await ref
      .read(apiProvider)
      .sendNow('PATCH', '/me/devices/${device.id}', body: {'main': true});
  await devices.refresh();
}
