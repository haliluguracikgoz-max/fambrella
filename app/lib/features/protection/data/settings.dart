import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';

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
class PhoneSettings {
  PhoneSettings(Map<Guard, GuardState> guards, {this.usesSms = true})
    : missing = _with(guards, GuardState.missing, usesSms: usesSms),
      fine = _with(guards, GuardState.ok, usesSms: usesSms);

  /// As the server passes them on: `{battery: 'ok'}`.
  factory PhoneSettings.fromJson(Json guards, {bool usesSms = true}) =>
      PhoneSettings({
        for (final guard in Guard.values)
          guard: ?GuardState.values.asNameMap()[guards[guard.name]],
      }, usesSms: usesSms);

  /// Whether an SOS of this person goes out by SMS at all.
  final bool usesSms;
  final List<PhoneSetting> missing;
  final List<PhoneSetting> fine;

  bool get isReady => missing.isEmpty;

  /// Nothing is known yet.
  bool get isEmpty => missing.isEmpty && fine.isEmpty;

  static List<PhoneSetting> _with(
    Map<Guard, GuardState> guards,
    GuardState state, {
    required bool usesSms,
  }) => [
    for (final setting in PhoneSetting.values)
      if (setting != PhoneSetting.sms || usesSms)
        if (_stateOf([for (final guard in setting.guards) ?guards[guard]]) ==
            state)
          setting,
  ];

  static GuardState? _stateOf(List<GuardState> states) =>
      states.firstWhereOrNull((one) => one == GuardState.missing) ??
      states.firstWhereOrNull((one) => one == GuardState.ok);
}
