import 'dart:async';

import 'package:fambrella/features/meds/data/dose.dart';
import 'package:fambrella/features/meds/data/meds_providers.dart';
import 'package:fambrella/features/meds/data/person_meds.dart';
import 'package:fambrella/features/meds/ui/doses_sheet.dart';
import 'package:fambrella/features/meds/ui/give_answer.dart';
import 'package:fambrella/features/meds/ui/meds_words.dart';
import 'package:fambrella/features/meds/ui/waiting_doses.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// My own doses for "Bugün", one entry for every time.
TodayItems medsToday(BuildContext context, WidgetRef ref) =>
    TodayItems.from(ref.watch(familyMedsProvider), (all) {
      final meds = all.mine;
      return [
        for (final slot in meds.todaysSlots)
          // What was only skipped is no news on the day itself.
          if (slot.isOpen || slot.doses.any((dose) => dose.isTaken))
            _item(context, ref, meds, slot),
      ];
    }, refresh: () => refreshMeds(ref));

TodayItem _item(
  BuildContext context,
  WidgetRef ref,
  PersonMeds meds,
  DoseSlot slot,
) {
  final l10n = context.l10n;
  final open = slot.open;
  final (title, detail) = MedsWords.of(context).entry(
    open.isNotEmpty
        ? open
        : [
            for (final dose in slot.doses)
              if (dose.isTaken) dose,
          ],
  );
  final isAskedFor = meds.waiting.any((other) => other.dueAt == slot.dueAt);
  return TodayItem(
    id: slot.reminderId,
    at: slot.dueAt,
    title: title,
    detail: detail,
    status: open.isEmpty
        ? TodayStatus.done
        : slot.isDue
        ? TodayStatus.due
        : slot.isMissed
        ? TodayStatus.missed
        : TodayStatus.open,
    actions: open.isEmpty || (slot.isMissed && !isAskedFor)
        ? null
        : (context) => [
            TookButton(
              l10n.medsTook,
              onPressed: () => giveAnswer(context, ref, slot, DoseAnswer.taken),
            ),
            if (slot.isDue)
              FbButton.quiet(
                l10n.medsPutOff(n: DoseAnswers.putOffMinutes),
                dense: true,
                onPressed: () => putOff(context, ref, slot),
              ),
          ],
    onTap: () => unawaited(showDoses(context, slot, isMine: true)),
  );
}
