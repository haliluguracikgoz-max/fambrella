import 'package:clock/clock.dart';
import 'package:fambrella/features/protection/data/link_days.dart';
import 'package:fambrella/features/protection/data/settings.dart';
import 'package:fambrella/modules/modules.dart';

/// The settings of this phone. Null as long as the phone has not said it.
final ownSettingsProvider = Provider<PhoneSettings?>((ref) {
  final guards = ref.watch(protectionProvider).valueOrNull;
  if (guards == null) return null;
  final contacts = ref.watch(myEmergencyContactsProvider) ?? const [];
  final settings = PhoneSettings(
    guards,
    needsSms: FbBuild.sendSms && contacts.isNotEmpty,
  );
  final ringer = ref.watch(familyNowProvider)?.me.presence?.ringer;
  // The phone itself knows better than what our server heard a while ago: in total
  // silence it calls this one missing as well.
  return ringer == Ringer.totalSilence &&
          settings.missing.contains(PhoneSetting.silentOverride)
      ? settings.asMute()
      : settings;
});

/// How the connection of this phone was in the last days. Read again whenever it changes.
final linkDaysProvider = FutureProvider<LinkDays>((ref) async {
  ref.watch(linkStateProvider);
  final diary = await ref.watch(fbCoreProvider).linkDiary();
  return LinkDays.read(diary, now: clock.now());
});
