import 'package:fambrella/features/meds/data/dose.dart';
import 'package:fambrella/features/meds/data/med.dart';
import 'package:fambrella/features/meds/data/person_meds.dart';
import 'package:fambrella/features/meds/ui/meds_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A medicine once, with its day in one line and how long the box lasts.
class MedRow extends StatelessWidget {
  const MedRow({
    required this.med,
    required this.meds,
    required this.person,
    this.onTap,
    super.key,
  });

  final Med med;

  /// All medicines of [person], to whom this one belongs.
  final PersonMeds meds;
  final String person;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    final t = context.type;
    final words = MedsWords.of(context);
    final isLarge = context.textScale > 1.4;
    final lasts = switch (words.lasts(meds, med)) {
      (final text, :final isLow) => Text(
        text,
        textAlign: isLarge ? TextAlign.start : TextAlign.end,
        style: t.caption.tabular.tinted(isLow ? c.warn : c.inkSoft),
      ),
      null => null,
    };
    return FbTap(
      onTap: onTap,
      child: Padding(
        padding: FbSpace.page.copyWith(top: 12, bottom: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic,
              children: [
                Expanded(
                  child: Text(words.own(med.name), style: t.body.tinted(c.ink)),
                ),
                if (lasts != null && !isLarge) ...[
                  const SizedBox(width: 12),
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 160),
                    child: lasts,
                  ),
                ],
              ],
            ),
            Wrap(
              spacing: 20,
              children: [
                for (final (text, state) in _times(l10n, words))
                  _Time(text, state: state),
              ],
            ),
            if (med.isWaiting)
              Text(
                l10n.medsWaitingFor(name: person),
                style: t.caption.tinted(c.inkSoft),
              )
            else if (isLarge)
              ?lasts,
          ],
        ),
      ),
    );
  }

  /// What there is today, or else the next day on which it is taken.
  List<(String, DoseState)> _times(L10n l10n, MedsWords words) {
    final today = [
      for (final dose in meds.on(meds.today))
        if (dose.medId == med.id)
          (
            switch (dose.state) {
              DoseState.missed => l10n.medsRowMissed(
                time: words.clock(dose.time),
              ),
              DoseState.skipped => l10n.medsRowSkipped(
                time: words.clock(dose.time),
              ),
              _ => words.clock(dose.time),
            },
            dose.state,
          ),
    ];
    if (today.isNotEmpty) return today;
    final day = meds.nextDay(med);
    if (day == null) return const [];
    return [
      for (final (i, time) in med.times.indexed)
        (
          i == 0
              ? words.sentence(
                  words.when(
                    day.add(Duration(hours: time.hour, minutes: time.minute)),
                    meds.today,
                  ),
                )
              : words.clock(time),
          DoseState.upcoming,
        ),
    ];
  }
}

class _Time extends StatelessWidget {
  const _Time(this.text, {required this.state});

  final String text;
  final DoseState state;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final color = switch (state) {
      DoseState.due => c.ink,
      DoseState.missed => c.warn,
      _ => c.inkSoft,
    };
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Flexible(
          child: Text(text, style: context.type.body.tabular.tinted(color)),
        ),
        if (state == DoseState.taken || state == DoseState.late) ...[
          const SizedBox(width: 4),
          Icon(
            FbIcons.check,
            size: 16,
            color: color,
            semanticLabel: context.l10n.medsTaken,
          ),
        ],
      ],
    );
  }
}
