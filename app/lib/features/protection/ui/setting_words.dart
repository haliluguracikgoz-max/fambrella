import 'package:fambrella/features/protection/data/settings.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// What is missing on a phone, told by what happens and not by the name of a setting.
@immutable
class Fault {
  const Fault(
    this.setting, {
    required this.title,
    this.because,
    this.isWorst = false,
  });

  final PhoneSetting setting;
  final String title;
  final String? because;

  /// Nothing rings at all.
  final bool isWorst;
}

/// The faults of the own phone, or [ofOther]. [drops]: how often the connection was gone in
/// the last [days], known only of the own one.
List<Fault> faultsIn(
  PhoneSettings settings,
  L10n l10n, {
  bool ofOther = false,
  int drops = 0,
  int days = 1,
}) => [
  for (final setting in settings.missing)
    switch (setting) {
      PhoneSetting.silentOverride when settings.isMute => Fault(
        setting,
        title: l10n.protectionMute,
        because: l10n.protectionMuteBecause,
        isWorst: true,
      ),
      PhoneSetting.battery when drops > 1 => Fault(
        setting,
        title: l10n.protectionLacks(what: 'batteryOften'),
        because: l10n.protectionBecauseDrops(days: days, n: drops),
      ),
      PhoneSetting.battery || PhoneSetting.silentOverride => Fault(
        setting,
        title: l10n.protectionLacks(what: setting.name),
        because: l10n.protectionBecause(what: setting.name),
      ),
      PhoneSetting.location => Fault(
        setting,
        title: l10n.protectionLacks(
          what: switch ((ofOther, settings.lacksLocation)) {
            (false, true) => 'location',
            (false, false) => 'locationClosed',
            (true, true) => 'theirLocation',
            (true, false) => 'theirLocationClosed',
          },
        ),
      ),
      _ => Fault(setting, title: l10n.protectionLacks(what: setting.name)),
    },
];

String fineWords(PhoneSetting setting, L10n l10n, {bool ofOther = false}) =>
    l10n.protectionFine(
      what: ofOther && setting == PhoneSetting.location
          ? 'theirLocation'
          : setting.name,
    );
