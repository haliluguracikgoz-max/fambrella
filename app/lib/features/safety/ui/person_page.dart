import 'dart:async';

import 'package:fambrella/features/safety/ui/battery_sheet.dart';
import 'package:fambrella/features/safety/ui/first_people.dart';
import 'package:fambrella/features/safety/ui/inactivity_sheets.dart';
import 'package:fambrella/features/safety/ui/mine_page.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What happens when a child or an elder does not move, and who hears of it. For the
/// admins of the family.
class PersonSafetyPage extends ConsumerWidget {
  const PersonSafetyPage(this.memberId, {super.key});

  final String memberId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    if (family == null) {
      return FbPage(title: l10n.safetyTitle, body: const FbSkeletonRows());
    }
    final member = family.member(memberId);
    if (member != null && family.isMe(member)) return const MySafetyPage();
    if (member == null || !family.canEdit(member, Editable.safety)) {
      return FbPage(title: l10n.safetyTitle, body: const FbGone());
    }
    final first = FirstPeople(family, member);
    final settings = ref.watch(safetyProvider(memberId));
    Future<void> refresh() =>
        ref.read(safetyProvider(memberId).notifier).refresh();
    if (member.presence?.state == PresenceState.paused || member.hearsNothing) {
      return _Stopped(member, settings: settings, onRefresh: refresh);
    }
    return FbPage(
      title: l10n.safetyFirst(
        who: first.who,
        name: context.format.isolate(member.name),
        names: first.names(context),
      ),
      onRefresh: refresh,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          FirstFaces(first),
          FbData(
            value: settings,
            onRetry: refresh,
            builder: (context, settings) =>
                _Rows(first: first, settings: settings),
          ),
        ],
      ),
    );
  }
}

/// Nothing of this happens while Fambrella or the protection is off on their phone. Nobody
/// may believe that it does, and all of it can still be made ready for afterwards.
class _Stopped extends ConsumerWidget {
  const _Stopped(
    this.member, {
    required this.settings,
    required this.onRefresh,
  });

  final Member member;
  final AsyncValue<Cached<SafetySettings>> settings;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return FbPage(
      title: l10n.safetyStopped(name: context.format.isolate(member.name)),
      subtitle: l10n.safetyStoppedWhy(
        why: member.hearsNothing ? 'app' : 'protection',
      ),
      face: MemberAvatar(member, size: FbHead.faceSize),
      onRefresh: onRefresh,
      bottom: canCall(member)
          ? FbButton(
              l10n.checkinsCall,
              icon: FbIcons.phone,
              onPressed: () => callPhone(context, member.phone!),
            )
          : null,
      body: FbData(
        value: settings,
        onRetry: onRefresh,
        builder: (context, settings) {
          final still = settings.inactivity;
          final quiet = context.colors.inkSoft;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
                child: Semantics(
                  header: true,
                  child: Text(
                    l10n.safetyAfterwards,
                    style: context.type.heading,
                  ),
                ),
              ),
              FbGroup.plain(
                children: [
                  IfRow.resting(
                    title: l10n.safetyStill(n: still.hours),
                    onTap: () => unawaited(chooseInactivity(context, member)),
                  ),
                  FbSwitchRow(
                    title: still.worksOn(ref.watch(dayProvider))
                        ? l10n.safetyNight
                        : l10n.safetyNoSignal,
                    titleColor: quiet,
                    value: settings.tellsUnreachable,
                    onChanged: (tells) => _change(
                      context,
                      ref,
                      member,
                      settings.withUnreachable(tells: tells),
                    ),
                  ),
                  IfRow.resting(
                    title: l10n.safetyBattery(
                      level: context.format.percent(settings.batteryPercent),
                    ),
                    onTap: () => unawaited(chooseBattery(context, member)),
                  ),
                ],
              ),
            ],
          );
        },
      ),
    );
  }
}

void _change(
  BuildContext context,
  WidgetRef ref,
  Member member,
  SafetySettings settings,
) =>
    unawaited(sendOrSay(context, () => changeSafety(ref, member.id, settings)));

class _Rows extends ConsumerWidget {
  const _Rows({required this.first, required this.settings});

  final FirstPeople first;
  final SafetySettings settings;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final format = context.format;
    final member = first.member;
    final who = first.who;
    final still = settings.inactivity;
    final today = ref.watch(dayProvider);
    final isPaused = still.isPausedOn(today);
    final isOn = still.worksOn(today);
    return FbGroup.plain(
      footer: l10n.safetySeesIt(name: format.isolate(member.name)),
      children: [
        IfRow(
          title: l10n.safetyStill(n: still.hours),
          then: isOn
              ? l10n.safetyStillThen(
                  who: who,
                  close: settings.closeAfter,
                  family: settings.familyAfter,
                )
              : isPaused
              ? l10n.safetyOffUntil(day: format.longDay(still.pausedUntil!))
              : l10n.coreOff,
          warns: isPaused,
          onTap: () => unawaited(chooseInactivity(context, member)),
        ),
        // While somebody watches over the day, the day is told of anyway.
        FbSwitchRow(
          title: isOn ? l10n.safetyNight : l10n.safetyNoSignal,
          subtitle: isOn
              ? l10n.safetyNightThen(who: who)
              : l10n.safetyNoSignalThen(who: who),
          value: settings.tellsUnreachable,
          onChanged: (tells) => _change(
            context,
            ref,
            member,
            settings.withUnreachable(tells: tells),
          ),
        ),
        IfRow(
          title: l10n.safetyBattery(
            level: format.percent(settings.batteryPercent),
          ),
          then: l10n.safetyBatteryThen(who: who),
          onTap: () => unawaited(chooseBattery(context, member)),
        ),
      ],
    );
  }
}
