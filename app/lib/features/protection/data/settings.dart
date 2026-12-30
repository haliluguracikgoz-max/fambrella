import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// What a phone has to allow, in the order in which it matters. The position is one line,
/// although Android asks for it twice.
enum PhoneSetting {
  battery([Guard.battery]),
  silentOverride([Guard.silentOverride]),
  fullScreen([Guard.fullScreen]),
  notifications([Guard.notifications]),
  location([Guard.location, Guard.backgroundLocation]),
  unused([Guard.unused]),
  exactAlarm([Guard.exactAlarm]),
  sms([Guard.sms]);

  const PhoneSetting(this.guards);

  final List<Guard> guards;
}

/// The settings of one phone: what is missing and what is in order. What a phone does not
/// have is not counted.
@immutable
class PhoneSettings {
  const PhoneSettings._({
    required this.missing,
    required this.fine,
    required this.isMute,
    required this.lacksLocation,
  });

  /// The same phone in the strictest mode of Android, where not even an alarm rings.
  PhoneSettings asMute() => PhoneSettings._(
    missing: [
      PhoneSetting.silentOverride,
      for (final setting in missing)
        if (setting != PhoneSetting.silentOverride) setting,
    ],
    fine: [
      for (final setting in fine)
        if (setting != PhoneSetting.silentOverride) setting,
    ],
    isMute: true,
    lacksLocation: lacksLocation,
  );

  /// [needsSms]: whether an SMS of this person has anywhere to go.
  factory PhoneSettings(
    Map<Guard, GuardState> guards, {
    bool needsSms = false,
  }) {
    final states = {
      for (final setting in PhoneSetting.values)
        setting: ?_stateOf([
          for (final guard in setting.guards) ?guards[guard],
        ]),
    };
    if (!needsSms) states.remove(PhoneSetting.sms);
    List<PhoneSetting> all(GuardState state) => [
      for (final MapEntry(:key, :value) in states.entries)
        if (value == state) key,
    ];
    return PhoneSettings._(
      missing: all(GuardState.missing),
      fine: all(GuardState.ok),
      isMute: false,
      lacksLocation: guards[Guard.location] == GuardState.missing,
    );
  }

  /// As the server passes them on: `{battery: 'ok'}`.
  factory PhoneSettings.fromJson(Json guards) => PhoneSettings({
    for (final guard in Guard.values)
      guard: ?GuardState.values.asNameMap()[guards[guard.name]],
  });

  final List<PhoneSetting> missing;
  final List<PhoneSetting> fine;

  /// Nothing at all rings on this phone. Stands above everything else.
  final bool isMute;

  /// Not even while the app is open.
  final bool lacksLocation;

  bool get isReady => missing.isEmpty;

  static GuardState? _stateOf(List<GuardState> states) =>
      states.firstWhereOrNull((one) => one == GuardState.missing) ??
      states.firstWhereOrNull((one) => one == GuardState.ok);
}
