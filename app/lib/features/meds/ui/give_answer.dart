import 'dart:async';

import 'package:fambrella/domain/meds/meds.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Aldım" or "Atla" for what is still open of [slot], or for [only] some of it, with a
/// word that it counts and a way back.
void giveAnswer(
  BuildContext context,
  WidgetRef ref,
  DoseSlot slot,
  DoseAnswer answer, {
  List<Dose>? only,
}) {
  final l10n = context.l10n;
  final answers = ref.read(doseAnswersProvider);
  final doses = only ?? slot.open;
  unawaited(answers.give(slot, answer, only: doses));
  final text = switch (doses) {
    [final one] when answer == DoseAnswer.skipped => l10n.medsWasSkipped(
      name: context.format.isolate(one.name),
    ),
    [final one] => l10n.medsWasTaken(name: context.format.isolate(one.name)),
    _ => l10n.medsAllTaken,
  };
  showFbToast(
    context,
    text,
    icon: answer == DoseAnswer.taken ? FbIcons.check : null,
    actionLabel: l10n.medsUndo,
    onAction: () => unawaited(answers.give(slot, DoseAnswer.due, only: doses)),
  );
}

void putOff(BuildContext context, WidgetRef ref, DoseSlot slot) {
  unawaited(quietly(() => ref.read(doseAnswersProvider).putOff(slot)));
  showFbToast(
    context,
    context.l10n.medsWasPutOff(n: DoseAnswers.putOffMinutes),
  );
}

/// Says it, on whatever page, when the server did not take an answer.
Widget? tellRefusedAnswers(BuildContext context, WidgetRef ref) {
  // The big buttons say it themselves, on a page that waits until it is read.
  if (ref.watch(simpleModeProvider)) return null;
  ref.listen(refusedAnswersProvider, (_, refused) {
    final error = refused.valueOrNull;
    if (error != null) showFbToast(context, error.text(context.l10n));
  });
  return null;
}
