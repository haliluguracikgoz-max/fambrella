import 'dart:async';

import 'package:fambrella/features/meds/data/dose.dart';
import 'package:fambrella/features/meds/data/meds_providers.dart';
import 'package:fambrella/features/meds/data/person_meds.dart';
import 'package:fambrella/features/meds/ui/dose_sheet.dart';
import 'package:fambrella/features/meds/ui/dose_sign.dart';
import 'package:fambrella/features/meds/ui/meds_words.dart';
import 'package:fambrella/features/meds/ui/swipe_back_in_time.dart';
import 'package:fambrella/features/meds/ui/week_grid.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// How seven days went. What was different from the plan stands below in words, and so
/// nobody has to learn the signs.
class WeekScreen extends ConsumerStatefulWidget {
  const WeekScreen(this.memberId, {super.key});

  final String memberId;

  @override
  ConsumerState<WeekScreen> createState() => _WeekScreenState();
}

class _WeekScreenState extends ConsumerState<WeekScreen> {
  int _weeksBack = 0;

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(familyMedsProvider);
    final all = value.hasError ? null : value.valueOrNull?.value;
    if (all == null) {
      return FbPage(
        body: FbData(
          value: value,
          onRetry: () => unawaited(refreshMeds(ref)),
          skeleton: const FbSkeletonRows(avatar: false),
          builder: (_, _) => const SizedBox.shrink(),
        ),
      );
    }
    final family = all.family;
    final person = family.member(widget.memberId);
    if (person == null || !family.canSee(person, Private.meds)) {
      return const FbPage(body: FbGone());
    }
    final meds = all.of(person.id);
    final today = meds.today;
    final last = DateTime(today.year, today.month, today.day - 7 * _weeksBack);
    final days = daysUntil(last, count: 7);
    final isLastWeek = _weeksBack == 0;
    final AsyncValue<Cached<Object>> week;
    final List<Dose>? doses;
    if (isLastWeek) {
      week = value;
      doses = [
        for (final dose in meds.doses)
          if (!dose.day.isBefore(days.first) && !dose.day.isAfter(last)) dose,
      ];
    } else {
      final earlier = weekDosesProvider((of: person.id, last: last));
      final read = ref.watch(earlier);
      week = read;
      doses = read.valueOrNull?.value;
    }
    final words = MedsWords.of(context);
    final count = DoseCount.of(doses ?? const []);
    final line = isLastWeek
        ? words.week(count) ?? context.l10n.medsNone
        : doses == null
        ? words.range(days.first, last)
        : words.earlierWeek(count, days.first, last);
    final isMe = family.isMe(person);
    final canGoBack = !isLastWeek && doses == null
        ? false
        : all.firstDayOf(person.id)?.isBefore(days.first) ?? false;
    return FbPage(
      title: isMe ? line : person.name,
      subtitle: isMe ? null : line,
      onRefresh: () => isLastWeek
          ? refreshMeds(ref)
          : ref
                .read(weekDosesProvider((of: person.id, last: last)).notifier)
                .refresh(),
      body: SwipeBackInTime(
        earlierLabel: context.l10n.medsEarlierWeek,
        laterLabel: context.l10n.medsLaterWeek,
        onEarlier: canGoBack ? () => setState(() => _weeksBack++) : null,
        onLater: isLastWeek ? null : () => setState(() => _weeksBack--),
        child: FbData(
          value: week,
          onRetry: () => unawaited(refreshMeds(ref)),
          skeleton: const FbSkeletonRows(avatar: false),
          builder: (context, _) => _Week(
            days: days,
            today: today,
            doses: doses ?? const [],
            onTap: (dose) => unawaited(
              showDose(
                context,
                dose,
                canEdit: family.canEdit(person, Editable.meds),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Week extends StatelessWidget {
  const _Week({
    required this.days,
    required this.today,
    required this.doses,
    required this.onTap,
  });

  final List<DateTime> days;
  final DateTime today;
  final List<Dose> doses;
  final ValueChanged<Dose> onTap;

  @override
  Widget build(BuildContext context) {
    final words = MedsWords.of(context);
    final different = [
      for (final dose in doses.reversed)
        if (dose.isMissed ||
            dose.state == DoseState.skipped ||
            dose.state == DoseState.late)
          dose,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        WeekGrid(days: days, today: today, doses: doses, onTap: onTap),
        const SizedBox(height: 22),
        for (final dose in different)
          FbRow(
            // As wide as a face, so that the words stand on the second line.
            leading: SizedBox(
              width: 44,
              child: Align(
                alignment: AlignmentDirectional.centerStart,
                child: DoseSign(dose.state),
              ),
            ),
            title: words.state(dose),
            subtitle: words.doseOf(dose, taken: true),
            chevron: false,
            onTap: () => onTap(dose),
          ),
      ],
    );
  }
}
