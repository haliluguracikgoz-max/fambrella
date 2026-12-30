import 'dart:async';

import 'package:fambrella/features/meds/data/dose.dart';
import 'package:fambrella/features/meds/data/meds_providers.dart';
import 'package:fambrella/features/meds/ui/doses_sheet.dart';
import 'package:fambrella/features/meds/ui/give_answer.dart';
import 'package:fambrella/features/meds/ui/meds_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What waits for an answer, the oldest first. The one that is due now is lit. An entry
/// closes when it is answered.
class WaitingDoses extends ConsumerWidget {
  const WaitingDoses({required this.slots, required this.isMine, super.key});

  final List<DoseSlot> slots;

  /// Otherwise somebody answers for the person, and cannot put it off.
  final bool isMine;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final words = MedsWords.of(context);
    final lit = slots.where((slot) => slot.isDue).firstOrNull;
    // One button of a page is filled at most.
    final first = lit ?? slots.firstOrNull;
    return _Steady(
      about: slots.firstOrNull?.dueAt,
      child: AnimatedSize(
        duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
        curve: FbMotion.ease,
        alignment: Alignment.topCenter,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final slot in slots)
              _entry(
                context,
                ref,
                slot,
                words: words.entry(slot.open),
                state: slot == lit
                    ? FbTimeState.lit
                    : slot.isMissed
                    ? FbTimeState.missed
                    : FbTimeState.open,
                took: isMine ? l10n.medsTook : l10n.medsTheyTook,
                isFirst: slot == first,
              ),
          ],
        ),
      ),
    );
  }

  Widget _entry(
    BuildContext context,
    WidgetRef ref,
    DoseSlot slot, {
    required (String, String) words,
    required FbTimeState state,
    required String took,
    required bool isFirst,
  }) => FbTimeRow(
    key: ValueKey(slot.dueAt),
    time: context.format.clock(slot.onTheirClock),
    title: words.$1,
    detail: words.$2,
    state: state,
    onTap: () => showDoses(context, slot, isMine: isMine),
    actions: [
      TookButton(
        took,
        isFirst: isFirst,
        onPressed: () => giveAnswer(context, ref, slot, DoseAnswer.taken),
      ),
      if (isMine && state == FbTimeState.lit)
        FbButton.quiet(
          context.l10n.medsPutOff(n: DoseAnswers.putOffMinutes),
          dense: true,
          onPressed: () => putOff(context, ref, slot),
        ),
    ],
  );
}

/// "Aldım" inside a list: as high as every dense button, and wide enough to be the one
/// thing to press.
class TookButton extends StatelessWidget {
  const TookButton(
    this.label, {
    required this.onPressed,
    this.isFirst = true,
    super.key,
  });

  final String label;

  /// Filled. Where several stand next to each other they are outlines.
  final bool isFirst;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: const BoxConstraints(minWidth: 104),
    child: isFirst
        ? FbButton(label, dense: true, expand: false, onPressed: onPressed)
        : FbButton.outline(
            label,
            dense: true,
            expand: false,
            onPressed: onPressed,
          ),
  );
}

/// After an answer the next dose moves to where the finger still is. For a moment
/// nothing can be pressed, so that a second tap does not answer it too.
class _Steady extends StatefulWidget {
  const _Steady({required this.about, required this.child});

  final Object? about;
  final Widget child;

  @override
  State<_Steady> createState() => _SteadyState();
}

class _SteadyState extends State<_Steady> {
  static const _moment = Duration(milliseconds: 600);
  Timer? _timer;

  @override
  void didUpdateWidget(_Steady old) {
    super.didUpdateWidget(old);
    if (old.about == widget.about) return;
    _timer?.cancel();
    _timer = Timer(_moment, () => setState(() => _timer = null));
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) =>
      AbsorbPointer(absorbing: _timer != null, child: widget.child);
}
