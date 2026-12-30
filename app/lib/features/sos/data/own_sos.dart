import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/features/sos/data/own_news.dart';
import 'package:fambrella/modules/modules.dart';

/// The SOS that runs from this phone, when everybody may know of it. A silent one is
/// never in here, so that no screen gives it away by accident.
final ownLoudSosProvider = Provider<SosProgress?>((ref) {
  final own = ref.watch(ownSosProvider).valueOrNull;
  if (own == null || own.stage == SosStage.ended) return null;
  return own.kind == SosKind.silent ? null : own;
});

/// The SOS that was ended on the screen of this app, not from the lock screen and not by
/// somebody in the family.
final endedHereProvider = StateProvider<String?>((ref) => null);

/// When the own SOS began, on the clock of this phone. Nothing on screen may depend on
/// whether that clock is right, as long as the SOS began before our eyes.
final ownSosBeganProvider = NotifierProvider<OwnSosBegan, DateTime?>(
  OwnSosBegan.new,
);

class OwnSosBegan extends Notifier<DateTime?> {
  bool _wasQuiet = false;
  String? _id;

  @override
  DateTime? build() {
    final own = ref.watch(ownSosProvider);
    final progress = own.valueOrNull;
    if (progress == null) {
      _wasQuiet = own.hasValue;
      _id = null;
      return null;
    }
    if (progress.id == _id) return stateOrNull;
    _id = progress.id;
    return _wasQuiet ? clock.now() : progress.startedAt ?? clock.now();
  }
}

/// What the page of the own SOS says at this moment, with everything this phone knows.
OwnNews ownNews(WidgetRef ref, SosProgress progress, DateTime now) {
  final began = ref.watch(ownSosBeganProvider) ?? now;
  return OwnNews.of(
    progress,
    now: now,
    passed: now.isBefore(began) ? Duration.zero : now.difference(began),
    family: ref.watch(familyNowProvider),
    locations:
        ref.watch(locationsProvider).valueOrNull?.value ?? const Locations(),
    isOffline: ref.watch(networkProvider).valueOrNull == false,
  );
}

/// Whether this person knows what an SOS is like: tried it, did not want to, or needed it.
final hasTriedSosProvider = NotifierProvider<HasTriedSos, bool>(
  HasTriedSos.new,
);

class HasTriedSos extends Notifier<bool> {
  static const _key = 'user.sosTried';

  @override
  bool build() {
    ref.watch(accountKeyProvider);
    final isRunning = ref.watch(
      ownLoudSosProvider.select((running) => running != null),
    );
    if (isRunning) _remember();
    return isRunning || ref.watch(settingsStoreProvider)[_key] == 'yes';
  }

  void done() {
    state = true;
    _remember();
  }

  void _remember() =>
      unawaited(ref.read(settingsStoreProvider).set(_key, 'yes'));
}
