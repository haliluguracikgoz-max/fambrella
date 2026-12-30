import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Şemsiyen açık": everybody hangs in the umbrella. What is missing stands below, two
/// things at most and never as a warning. Then the umbrella goes up and is the canopy of
/// home.
class ProtectedPage extends ConsumerStatefulWidget {
  const ProtectedPage({super.key});

  @override
  ConsumerState<ProtectedPage> createState() => _ProtectedPageState();
}

class _ProtectedPageState extends ConsumerState<ProtectedPage> {
  bool _isLeaving = false;

  Future<void> _leave() async {
    if (!context.reduceMotion) {
      setState(() => _isLeaving = true);
      await Future<void>.delayed(FbUmbrella.move);
      if (!mounted) return;
    }
    // Afterwards the gate opens home.
    ref.read(setupDoneProvider.notifier).finish();
  }

  /// Everybody who is there, with me in the middle. Five panels at most.
  List<Member> _people(FamilyState? family) {
    if (family == null) return const [];
    final others = family.others.take(4).toList();
    return [
      ...others.take(others.length ~/ 2),
      family.me,
      ...others.skip(others.length ~/ 2),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final guards = ref.watch(protectionProvider).valueOrNull ?? const {};
    final contacts = ref.watch(myEmergencyContactsProvider) ?? const [];
    final missing = _missing(l10n, guards, hasContacts: contacts.isNotEmpty);
    final user = ref.watch(userProvider);
    final licence = ref.watch(licenceProvider);
    final freeUntil = licence?.state == LicenceState.trial
        ? licence!.comingEnd
        : null;
    final people = _people(ref.watch(familyNowProvider));
    final places = [
      if (people.isEmpty && user != null)
        FbUmbrellaPlace(
          id: 'me',
          name: (user.displayName ?? '').split(RegExp(r'\s+')).first,
          face: (size) => FbAvatar(
            name: user.displayName ?? '',
            colorIndex: 0,
            photoUrl: user.photoUrl,
            size: size,
          ),
        ),
      for (final member in people)
        FbUmbrellaPlace(
          id: member.userId == user?.id ? 'me' : member.id,
          name: member.firstName,
          face: (size) => MemberAvatar(member, size: size, showState: false),
        ),
    ];
    final panels = switch (places.length) {
      1 => [null, ...places, null],
      2 => [...places, null],
      _ => places,
    };
    return PopScope(
      canPop: false,
      child: FbUmbrellaPage.low(
        umbrella: FbUmbrella(
          places: panels,
          lit: panels.indexWhere((place) => place?.id == 'me'),
          edge: _isLeaving
              ? FbCanopy.heightOf(context) - FbUmbrella.drop
              : FbUmbrella.low(context),
          face: switch (panels.length) {
            3 => 72,
            4 => 60,
            _ => 52,
          },
        ),
        bottom: AnimatedOpacity(
          opacity: _isLeaving ? 0 : 1,
          duration: FbMotion.fast,
          child: FbButton(
            l10n.onboardingEnter,
            onPressed: _isLeaving ? null : _leave,
          ),
        ),
        children: [
          AnimatedOpacity(
            opacity: _isLeaving ? 0 : 1,
            duration: FbMotion.fast,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                FbStepTitle(
                  l10n.onboardingProtected,
                  subtitle: _whatWorks(l10n, guards),
                  isLarge: true,
                ),
                const SizedBox(height: FbSpace.x4),
                for (final (i, row) in missing.indexed) ...[
                  if (i > 0) const FbHairline(indent: 60),
                  row,
                ],
                if (freeUntil != null)
                  Padding(
                    padding: FbSpace.page.copyWith(
                      top: missing.isEmpty ? 0 : FbSpace.item,
                    ),
                    child: Text(
                      l10n.onboardingTrial(
                        date: context.format.date(freeUntil),
                      ),
                      style: context.type.caption.tinted(
                        context.colors.inkSoft,
                      ),
                    ),
                  ),
                const SizedBox(height: 8),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Nothing is claimed that the phone does not say.
  String _whatWorks(L10n l10n, Map<Guard, GuardState> guards) {
    bool has(Guard guard) =>
        guards[guard] == GuardState.ok ||
        guards[guard] == GuardState.unavailable;
    final canHear = has(Guard.notifications) && has(Guard.battery);
    final canBeFound = has(Guard.location) && has(Guard.backgroundLocation);
    if (canHear && canBeFound) return l10n.onboardingWorksAll;
    if (canHear) return l10n.onboardingWorksAlarms;
    return canBeFound ? l10n.onboardingWorksLocation : l10n.onboardingWorksSos;
  }

  /// The two that matter most. The rest waits in "Koruma durumu".
  List<Widget> _missing(
    L10n l10n,
    Map<Guard, GuardState> guards, {
    required bool hasContacts,
  }) {
    bool lacks(Guard guard) => guards[guard] == GuardState.missing;
    final lacksLocation =
        lacks(Guard.location) || lacks(Guard.backgroundLocation);
    Widget row(
      IconData icon,
      String title,
      String means,
      VoidCallback onAllow,
    ) {
      final allow = FbButton.outline(
        l10n.onboardingAllow,
        dense: true,
        expand: false,
        onPressed: onAllow,
      );
      if (context.textScale <= 1.15) {
        return FbRow(
          icon: icon,
          title: title,
          subtitle: means,
          trailing: allow,
        );
      }
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          FbRow(icon: icon, title: title, subtitle: means),
          Padding(
            padding: const EdgeInsetsDirectional.only(start: 60, bottom: 10),
            child: allow,
          ),
        ],
      );
    }

    void Function() fix(Guard guard) =>
        () => unawaited(quietly(() => ref.read(fbCoreProvider).fix(guard)));
    return [
      if (lacks(Guard.notifications))
        row(
          FbIcons.bell,
          l10n.onboardingLacksNotifications,
          l10n.onboardingLacksNotificationsMeans,
          fix(Guard.notifications),
        ),
      if (lacks(Guard.battery))
        row(
          FbIcons.batteryCharging,
          l10n.onboardingLacksBattery,
          l10n.onboardingLacksBatteryMeans,
          fix(Guard.battery),
        ),
      if (lacksLocation)
        row(
          FbIcons.mapPin,
          l10n.onboardingLacksLocation,
          lacks(Guard.location)
              ? l10n.onboardingLacksLocationMeans
              : l10n.onboardingLacksBackgroundMeans,
          () => unawaited(context.push(Links.locationDisclosure)),
        ),
      if (lacks(Guard.silentOverride))
        row(
          FbIcons.speakerHigh,
          l10n.onboardingLacksSound,
          l10n.onboardingLacksSoundMeans,
          fix(Guard.silentOverride),
        ),
      if (lacks(Guard.fullScreen))
        row(
          FbIcons.deviceMobile,
          l10n.onboardingLacksScreen,
          l10n.onboardingLacksScreenMeans,
          fix(Guard.fullScreen),
        ),
      if (lacks(Guard.exactAlarm))
        row(
          FbIcons.alarm,
          l10n.onboardingLacksAlarm,
          l10n.onboardingLacksAlarmMeans,
          fix(Guard.exactAlarm),
        ),
      if (FbBuild.sendSms && lacks(Guard.sms) && hasContacts)
        row(
          FbIcons.chatText,
          l10n.onboardingLacksSms,
          l10n.onboardingLacksSmsMeans,
          () => unawaited(context.push(Links.smsDisclosure)),
        ),
    ].take(2).toList();
  }
}
