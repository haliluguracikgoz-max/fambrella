import 'package:collection/collection.dart';
import 'package:fambrella/domain/meds/meds.dart';
import 'package:fambrella/features/meds/ui/give_answer.dart';
import 'package:fambrella/features/meds/ui/waiting_doses.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The doses of one time, one by one, with "Aldım" and "Atla" for each.
Future<void> showDoses(
  BuildContext context,
  DoseSlot slot, {
  required bool isMine,
}) => showFbSheet<void>(
  context,
  builder: (_) => _DosesSheet(slot, isMine: isMine),
);

class _DosesSheet extends ConsumerWidget {
  const _DosesSheet(this.slot, {required this.isMine});

  final DoseSlot slot;
  final bool isMine;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // As it stands now. Another phone may have answered while the sheet was open.
    final now =
        slotsOf(
          ref
                  .watch(familyMedsProvider)
                  .valueOrNull
                  ?.value
                  .of(slot.memberId)
                  .doses ??
              const [],
        ).firstWhereOrNull((other) => other.dueAt == slot.dueAt) ??
        slot;
    final l10n = context.l10n;
    final took = isMine ? l10n.medsTook : l10n.medsTheyTook;
    final words = MedsWords.of(context);
    final time = context.format.clock(slot.onTheirClock);

    void answer(List<Dose> doses, DoseAnswer answer) {
      if (doses.length == now.open.length) Navigator.of(context).pop();
      giveAnswer(context, ref, now, answer, only: doses);
    }

    if (now.doses case [final one] when !one.isAnswered) {
      return FbSheet(
        title: words.own(one.name),
        message: l10n.medsAmountAndNote(
          amount: time,
          note: words.amount(one.amount, one.note),
        ),
        actions: [
          FbButton(took, onPressed: () => answer([one], DoseAnswer.taken)),
          FbButton.quiet(
            l10n.medsSkip,
            expand: true,
            onPressed: () => answer([one], DoseAnswer.skipped),
          ),
        ],
        children: const [],
      );
    }
    return FbSheet(
      title: time,
      children: [
        for (final (i, dose) in now.doses.indexed) ...[
          if (i > 0) const FbHairline(indent: FbSpace.margin),
          _DoseLine(
            dose,
            took: took,
            onAnswer: (value) => answer([dose], value),
            onUndo: () => ref
                .read(doseAnswersProvider)
                .give(now, DoseAnswer.due, only: [dose]),
          ),
        ],
      ],
    );
  }
}

/// A medicine of the time: its two buttons, or how it was answered.
class _DoseLine extends StatelessWidget {
  const _DoseLine(
    this.dose, {
    required this.took,
    required this.onAnswer,
    required this.onUndo,
  });

  final Dose dose;
  final String took;
  final ValueChanged<DoseAnswer> onAnswer;
  final VoidCallback onUndo;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    final t = context.type;
    final words = MedsWords.of(context);
    return Padding(
      padding: FbSpace.page.copyWith(top: 12, bottom: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(words.own(dose.name), style: t.body.tinted(c.ink)),
          const SizedBox(height: 2),
          Text(
            words.amount(dose.amount, dose.note),
            style: t.caption.tinted(c.inkSoft),
          ),
          const SizedBox(height: 4),
          if (dose.isAnswered)
            Wrap(
              spacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  spacing: 6,
                  children: [
                    if (dose.isTaken)
                      Icon(FbIcons.check, size: 20, color: c.inkSoft),
                    Flexible(
                      child: Text(
                        dose.isTaken ? l10n.medsTaken : l10n.medsSkipped,
                        style: t.label.tinted(c.inkSoft),
                      ),
                    ),
                  ],
                ),
                FbButton.quiet(l10n.medsUndo, dense: true, onPressed: onUndo),
              ],
            )
          else
            Wrap(
              spacing: 4,
              children: [
                // None of them is more important than the others.
                TookButton(
                  took,
                  isFirst: false,
                  onPressed: () => onAnswer(DoseAnswer.taken),
                ),
                FbButton.quiet(
                  l10n.medsSkip,
                  dense: true,
                  onPressed: () => onAnswer(DoseAnswer.skipped),
                ),
              ],
            ),
        ],
      ),
    );
  }
}
