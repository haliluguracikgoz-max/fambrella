import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/meds/data/dose.dart';
import 'package:fambrella/features/meds/data/meds_providers.dart';
import 'package:fambrella/features/meds/ui/dose_sign.dart';
import 'package:fambrella/features/meds/ui/meds_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One dose of the week: how it went and who said so. Whoever may answer for the person
/// can put it right.
Future<void> showDose(
  BuildContext context,
  Dose dose, {
  required bool canEdit,
}) => showFbSheet<void>(
  context,
  builder: (_) =>
      _DoseSheet(dose, canEdit: canEdit && dose.canBeAnswered(clock.now())),
);

class _DoseSheet extends ConsumerWidget {
  const _DoseSheet(this.dose, {required this.canEdit});

  final Dose dose;
  final bool canEdit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final words = MedsWords.of(context);
    final by = dose.by == null
        ? null
        : ref.watch(memberProvider(dose.by!))?.name;

    void choose(DoseAnswer answer, {DateTime? at}) {
      Navigator.of(context).pop();
      unawaited(ref.read(doseAnswersProvider).correct(dose, answer, at: at));
    }

    Future<void> chooseTime() async {
      final time = await showFbTimePicker(
        context,
        title: l10n.medsWhenTaken,
        initial: TimeOfDay.fromDateTime(
          dose.isTaken ? dose.theirClock(dose.at!) : dose.onTheirClock,
        ),
      );
      if (time != null && context.mounted) {
        choose(DoseAnswer.taken, at: dose.momentOf(time, now: clock.now()));
      }
    }

    Widget choice(DoseState state, String title, VoidCallback onTap) =>
        FbChoiceRow(title: title, selected: dose.state == state, onTap: onTap);

    return FbSheet(
      title: words.own(dose.name),
      message: l10n.medsAmountAndNote(
        amount: words.onWeekday(dose.onTheirClock),
        note: words.amount(dose.amount, dose.note),
      ),
      children: [
        if (canEdit) ...[
          choice(
            DoseState.taken,
            l10n.medsTaken,
            () => choose(DoseAnswer.taken, at: dose.dueAt),
          ),
          choice(
            DoseState.late,
            dose.state == DoseState.late
                ? l10n.medsLateAt(
                    time: context.format.clock(dose.theirClock(dose.at!)),
                  )
                : l10n.medsLate,
            () => unawaited(chooseTime()),
          ),
          choice(
            DoseState.skipped,
            l10n.medsSkipped,
            () => choose(DoseAnswer.skipped),
          ),
          if (!dose.dueAt.isAfter(clock.now()))
            choice(
              DoseState.missed,
              l10n.medsMissed,
              () => choose(DoseAnswer.due),
            ),
        ] else
          FbRow(
            leading: SizedBox(
              width: 24,
              child: Align(
                alignment: AlignmentDirectional.centerStart,
                child: DoseSign(dose.state),
              ),
            ),
            title: words.state(dose),
          ),
        if (by != null)
          Padding(
            padding: FbSpace.page.copyWith(top: 8),
            child: Text(
              l10n.medsMarkedBy(name: by),
              style: context.type.caption.tinted(context.colors.inkSoft),
            ),
          ),
      ],
    );
  }
}
