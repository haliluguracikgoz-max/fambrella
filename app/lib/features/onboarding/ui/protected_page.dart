import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Something this phone does not allow yet.
typedef _Lack = ({
  /// Where the first minutes have asked for it. Null for what they leave out.
  StartStep? step,
  IconData icon,
  String title,
  String means,
  VoidCallback allow,
});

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

  /// The same two places as at home a moment later.
  List<FbUmbrellaPlace> _withRoom(FamilyState family, FbUmbrellaPlace me) {
    final (first, second) = keptBesideMe(family);
    return [first.place, me, second.place];
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final guards = ref.watch(protectionProvider).valueOrNull ?? const {};
    final contacts = ref.watch(myEmergencyContactsProvider) ?? const [];
    final answered = ref.watch(answeredProvider);
    final lacks = _lacks(l10n, guards, hasContacts: contacts.isNotEmpty);
    bool isRefused(_Lack lack) => answered[lack.step] == false;
    // The two that matter most. The rest waits in "Koruma durumu", and whoever said
    // "Şimdi değil" a minute ago is not asked again.
    final rows = lacks.whereNot(isRefused).take(2).toList();
    final user = ref.watch(userProvider);
    final licence = ref.watch(licenceProvider);
    final freeUntil = licence?.state == LicenceState.trial
        ? licence!.comingEnd
        : null;
    final family = ref.watch(familyNowProvider);
    final isAlone = family != null && family.others.isEmpty;
    final people = _people(family);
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
      1 when isAlone => _withRoom(family, places.single),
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
                  subtitle: family == null
                      ? null
                      : [
                          isAlone
                              ? l10n.onboardingWorksAlone
                              : _whatWorks(l10n, guards),
                          if (lacks.firstWhereOrNull(isRefused) case final no?)
                            _whatThatMeans(l10n, guards, no),
                        ].join(' '),
                  isLarge: true,
                ),
                const SizedBox(height: FbSpace.x4),
                for (final (i, lack) in rows.indexed) ...[
                  if (i > 0) const FbHairline(indent: 60),
                  _LackRow(lack),
                ],
                if (freeUntil != null)
                  Padding(
                    padding: FbSpace.page.copyWith(
                      top: rows.isEmpty ? 0 : FbSpace.item,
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

  /// What a no means, in a sentence behind what works.
  String _whatThatMeans(
    L10n l10n,
    Map<Guard, GuardState> guards,
    _Lack refused,
  ) =>
      refused.step == StartStep.location &&
          guards[Guard.location] != GuardState.missing
      ? l10n.onboardingSeenWhileOpen
      : '${refused.means}.';

  /// What the phone does not allow, the weightiest first.
  List<_Lack> _lacks(
    L10n l10n,
    Map<Guard, GuardState> guards, {
    required bool hasContacts,
  }) {
    bool lacks(Guard guard) => guards[guard] == GuardState.missing;
    void Function() fix(Guard guard) =>
        () => unawaited(quietly(() => ref.read(fbCoreProvider).fix(guard)));
    return [
      if (lacks(Guard.notifications))
        (
          step: StartStep.notifications,
          icon: FbIcons.bell,
          title: l10n.onboardingLacksNotifications,
          means: l10n.onboardingLacksNotificationsMeans,
          allow: fix(Guard.notifications),
        ),
      if (lacks(Guard.battery))
        (
          step: StartStep.battery,
          icon: FbIcons.batteryCharging,
          title: l10n.onboardingLacksBattery,
          means: l10n.onboardingLacksBatteryMeans,
          allow: fix(Guard.battery),
        ),
      if (lacks(Guard.location) || lacks(Guard.backgroundLocation))
        (
          step: StartStep.location,
          icon: FbIcons.mapPin,
          title: l10n.onboardingLacksLocation,
          means: lacks(Guard.location)
              ? l10n.onboardingLacksLocationMeans
              : l10n.onboardingLacksBackgroundMeans,
          allow: () => unawaited(context.push(Links.locationDisclosure)),
        ),
      if (lacks(Guard.silentOverride))
        (
          step: StartStep.sound,
          icon: FbIcons.speakerHigh,
          title: l10n.onboardingLacksSound,
          means: l10n.onboardingLacksSoundMeans,
          allow: fix(Guard.silentOverride),
        ),
      if (lacks(Guard.fullScreen))
        (
          step: null,
          icon: FbIcons.deviceMobile,
          title: l10n.onboardingLacksScreen,
          means: l10n.onboardingLacksScreenMeans,
          allow: fix(Guard.fullScreen),
        ),
      if (lacks(Guard.exactAlarm))
        (
          step: null,
          icon: FbIcons.alarm,
          title: l10n.onboardingLacksAlarm,
          means: l10n.onboardingLacksAlarmMeans,
          allow: fix(Guard.exactAlarm),
        ),
      if (FbBuild.sendSms && lacks(Guard.sms) && hasContacts)
        (
          step: null,
          icon: FbIcons.chatText,
          title: l10n.onboardingLacksSms,
          means: l10n.onboardingLacksSmsMeans,
          allow: () => unawaited(context.push(Links.smsDisclosure)),
        ),
    ];
  }
}

/// What is missing, and the button that allows it.
class _LackRow extends StatelessWidget {
  const _LackRow(this.lack);

  final _Lack lack;

  @override
  Widget build(BuildContext context) {
    final allow = FbButton.outline(
      context.l10n.onboardingAllow,
      dense: true,
      expand: false,
      onPressed: lack.allow,
    );
    if (context.textScale <= 1.15) {
      return FbRow(
        icon: lack.icon,
        title: lack.title,
        subtitle: lack.means,
        trailing: allow,
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        FbRow(icon: lack.icon, title: lack.title, subtitle: lack.means),
        Padding(
          padding: const EdgeInsetsDirectional.only(start: 60, bottom: 10),
          child: allow,
        ),
      ],
    );
  }
}
