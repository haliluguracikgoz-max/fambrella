import 'dart:async';

import 'package:fambrella/features/safety/ui/battery_sheet.dart';
import 'package:fambrella/features/safety/ui/crash_sheet.dart';
import 'package:fambrella/features/safety/ui/first_people.dart';
import 'package:fambrella/features/safety/ui/inactivity_sheets.dart';
import 'package:fambrella/features/safety/ui/not_watched.dart';
import 'package:fambrella/features/safety/ui/siren_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What happens when something happens to me: read once from top to bottom, one knows all
/// of it.
class MySafetyPage extends ConsumerWidget {
  const MySafetyPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    if (family == null) {
      return FbPage(title: l10n.safetyTitle, body: const FbSkeletonRows());
    }
    final me = family.me;
    final first = FirstPeople(family, me);
    final isAlone = first.all.isEmpty;
    final settings = ref.watch(safetyProvider(me.id));
    Future<void> refresh() =>
        ref.read(safetyProvider(me.id).notifier).refresh();
    return FbPage(
      title: isAlone
          ? l10n.safetyAlone
          : l10n.safetyMyFirst(who: first.who, names: first.names(context)),
      subtitle: isAlone ? l10n.safetyAloneMeans : null,
      onRefresh: refresh,
      bottom: isAlone && family.canManage
          ? FbButton(
              l10n.safetyInvite,
              onPressed: () => unawaited(context.push(Links.inviteSomebody)),
            )
          : null,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (!isAlone) FirstFaces(first),
          if (ref.watch(protectionPausedProvider).valueOrNull ?? false)
            NotWatched(
              l10n.safetyPausedMe,
              onTap: () => unawaited(context.push(Links.protection)),
            ),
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
    final me = first.member;
    final isAlone = first.all.isEmpty;
    final still = settings.inactivity;
    final today = ref.watch(dayProvider);
    final isPaused = still.isPausedOn(today);
    final isOn = still.worksOn(today);
    final contacts = ref.watch(myEmergencyContactsProvider)?.length ?? 0;
    void go(String path) => unawaited(context.push(path));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FbGroup.plain(
          children: [
            IfRow(
              title: l10n.safetySos,
              then: isAlone
                  ? l10n.safetySosThenAlone(n: contacts)
                  : l10n.safetySosThen(n: contacts),
              onTap: () => go(Links.health),
            ),
            IfRow(
              title: l10n.safetyCrash,
              then: settings.asksAfterCrash
                  ? l10n.safetyCrashThen
                  : l10n.coreOff,
              onTap: () => unawaited(chooseCrash(context, me)),
            ),
            if (!isAlone) ...[
              IfRow(
                title: isOn
                    ? l10n.safetyMyStill(n: still.hours)
                    : l10n.safetyMyStillOff,
                then: isOn
                    ? l10n.safetyMyStillThen(
                        who: first.who,
                        close: settings.closeAfter,
                        names: first.names(context),
                        family: settings.familyAfter,
                      )
                    : isPaused
                    ? l10n.safetyOffUntil(
                        day: format.longDay(still.pausedUntil!),
                      )
                    : l10n.coreOff,
                warns: isPaused,
                onTap: () => unawaited(chooseInactivity(context, me)),
              ),
              IfRow(
                title: l10n.safetyMyBattery(
                  level: format.percent(settings.batteryPercent),
                ),
                then: l10n.safetyMyBatteryThen(who: first.who),
                onTap: () => unawaited(chooseBattery(context, me)),
              ),
            ],
          ],
        ),
        const SizedBox(height: FbSpace.x6),
        FbGroup.plain(
          children: [
            if (!isAlone) ...[
              IfRow(
                title: l10n.safetySiren,
                then: l10n.safetySirenThen(
                  allowed: sirenAllowedIn(settings.json).wire,
                ),
                onTap: () => unawaited(chooseSiren(context, me)),
              ),
              IfRow(
                title: l10n.safetySilent,
                then: l10n.safetySilentThen,
                onTap: () => go(Links.silentSosPeople),
              ),
            ],
            IfRow(
              title: l10n.safetyPractice,
              then: l10n.safetyPracticeThen,
              onTap: () => go(Links.sosPractice),
            ),
            if (!isAlone)
              IfRow(
                title: l10n.safetyTimer,
                then: l10n.safetyTimerThen,
                onTap: () => go('/timers'),
              ),
          ],
        ),
      ],
    );
  }
}
