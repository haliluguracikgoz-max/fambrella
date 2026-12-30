import 'dart:async';

import 'package:fambrella/features/safety/ui/battery_sheet.dart';
import 'package:fambrella/features/safety/ui/first_people.dart';
import 'package:fambrella/features/safety/ui/inactivity_sheets.dart';
import 'package:fambrella/features/safety/ui/mine_page.dart';
import 'package:fambrella/features/safety/ui/not_watched.dart';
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
          if (member.isAppOff)
            NotWatched(l10n.safetyAppOffThem)
          else if (member.presence?.state == PresenceState.paused)
            NotWatched(l10n.safetyPausedThem),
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
          onChanged: (tells) => unawaited(
            sendOrSay(
              context,
              () => changeSafety(
                ref,
                member.id,
                settings.withUnreachable(tells: tells),
              ),
            ),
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
