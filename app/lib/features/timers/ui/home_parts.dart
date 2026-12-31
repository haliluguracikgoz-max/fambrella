import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/features/timers/data/paths.dart';
import 'package:fambrella/features/timers/data/timers.dart';
import 'package:fambrella/features/timers/ui/parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

List<SafetyTimer> _known(WidgetRef ref) {
  final read = ref.watch(timersProvider);
  return read.hasError ? const [] : read.valueOrNull?.value ?? const [];
}

/// Below the canopy: whose time ran out, and mine once it is up. A timer that runs is
/// quiet, it stands in "Bugün" and in the notification.
List<HomeBanner> timerBanners(WidgetRef ref) {
  final family = ref.watch(familyNowProvider);
  if (family == null) return const [];
  final timers = _known(ref);
  final now = clock.now();
  final mine = timers.of(family.myId);
  final isLate = switch (mine?.phaseAt(now)) {
    TimerPhase.due || TimerPhase.alerted => true,
    _ => false,
  };
  return [
    for (final one in timers)
      if (one.memberId != family.myId && !one.isOver)
        if (family.member(one.memberId) case final person?)
          HomeBanner(
            id: 'timer-${one.id}',
            priority: HomeBannerPriority.sos,
            at: one.alertedAt,
            builder: (context) => PeopleBanner(
              people: [person],
              title: context.l10n.timersNoAnswer(
                name: context.format.isolate(person.name),
              ),
              isUrgent: true,
              onTap: () => unawaited(context.push(Links.timer(one.id))),
            ),
          ),
    if (mine != null && isLate)
      HomeBanner(
        id: 'timer-${mine.id}',
        priority: HomeBannerPriority.question,
        at: now,
        builder: (_) => _MyBanner(mine, family),
      ),
  ];
}

class _MyBanner extends ConsumerWidget {
  const _MyBanner(this.timer, this.family);

  final SafetyTimer timer;
  final FamilyState family;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return PeopleBanner(
      people: peopleOf(timer, family),
      title: l10n.timersTimeIsUp,
      onTap: () => unawaited(context.push(Links.timer(timer.id))),
      action: FbButton(
        l10n.timersOk,
        dense: true,
        expand: false,
        onPressed: () => unawaited(sayTimerOk(context, ref, timer)),
      ),
    );
  }
}

/// "İyiyim" from outside the page of the timer. Says what has become of it.
Future<void> sayTimerOk(
  BuildContext context,
  WidgetRef ref,
  SafetyTimer timer,
) async {
  // The banner or the entry is gone at once. What it says afterwards needs another place.
  final page = Navigator.of(context, rootNavigator: true).context;
  final actions = ref.read(timerActionsProvider);
  try {
    final hasIt = await actions.done(timer);
    if (!page.mounted) return;
    showFbToast(
      page,
      hasIt ? page.l10n.timersStopped : page.l10n.timersOkWaits,
      icon: hasIt ? FbIcons.check : FbIcons.clock,
    );
  } on ApiError catch (error) {
    if (page.mounted) showFbToast(page, error.text(page.l10n));
  }
}

/// Above "Bugün" as long as mine is not over.
TodayItems timerOfToday(BuildContext context, WidgetRef ref) {
  final l10n = context.l10n;
  final format = context.format;
  final family = ref.watch(familyNowProvider);
  return TodayItems.from(ref.watch(timersProvider), (timers) {
    final mine = family == null ? null : timers.of(family.myId);
    if (mine == null) return const [];
    final isRunning = mine.phaseAt(format.now) == TimerPhase.running;
    return [
      TodayItem(
        id: 'timer-${mine.id}',
        status: isRunning ? TodayStatus.running : TodayStatus.due,
        icon: FbIcons.timer,
        title: isRunning ? mine.note ?? l10n.timersTitle : l10n.timersTimeIsUp,
        detail: isRunning
            ? format.timeLeft(Duration(minutes: mine.minutesLeft(format.now)))
            : mine.note,
        people: peopleOf(mine, family!),
        actions: [
          TodayAction(
            l10n.timersOk,
            onPressed: () => unawaited(sayTimerOk(context, ref, mine)),
          ),
        ],
        onTap: () => unawaited(context.push(timersPath)),
      ),
    ];
  }, refresh: ref.read(timersProvider.notifier).refresh);
}

/// A timer in another family than the one on screen, or in one I was taken out of: mine
/// goes on there, and whoever chose me needs me all the same.
RunningStrip? timerStrip(WidgetRef ref) {
  final session = ref.watch(sessionProvider);
  if (session is! SignedIn) return null;
  final active = ref.watch(activeFamilyProvider);
  final here = session.memberships
      ?.firstWhereOrNull((one) => one.familyId == active)
      ?.memberId;
  final read = ref.watch(personalTimersProvider);
  final elsewhere = [
    if (!read.hasError)
      for (final one in read.valueOrNull?.value ?? const <PersonalTimer>[])
        if (!one.timer.isOver && one.around.myId != here) one,
  ].sortedBy<num>((one) => one.isMine ? 1 : 0);
  final personal = elsewhere.firstOrNull;
  if (personal == null) return null;
  final PersonalTimer(:timer, :around, :isMine) = personal;
  String words(FbFormat format, {bool isSpoken = false}) {
    final l10n = format.l10n;
    if (!isMine) {
      final name = around.member(timer.memberId)!.name;
      return l10n.timersNoAnswer(name: format.isolate(name));
    }
    if (timer.phaseAt(format.now) != TimerPhase.running) {
      return l10n.timersTimeIsUp;
    }
    final left = timer.endsAt.difference(format.now);
    return isSpoken
        ? l10n.timersTitle
        : l10n.timersStrip(time: format.countdown(left));
  }

  return RunningStrip(
    priority: isMine ? HomeBannerPriority.question : HomeBannerPriority.sos,
    label: words,
    spoken: (l10n) => words(
      FbFormat(FbLanguage.fromLocale(Locale(l10n.localeName)), l10n: l10n),
      isSpoken: true,
    ),
    path: Links.timer(timer.id),
  );
}
