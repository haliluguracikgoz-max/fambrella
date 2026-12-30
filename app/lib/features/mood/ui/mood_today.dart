import 'dart:async';

import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/features/mood/data/mood_providers.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/features/mood/ui/mood_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Below the list of "Bugün": the question, and once it is answered only the answer.
class MoodToday extends ConsumerWidget {
  const MoodToday({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mine = ref.watch(myMoodProvider);
    return AnimatedSize(
      duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
      curve: FbMotion.ease,
      alignment: Alignment.topCenter,
      child: mine == null ? const _Question() : _Answered(mine),
    );
  }
}

class _Question extends ConsumerWidget {
  const _Question();

  @override
  Widget build(BuildContext context, WidgetRef ref) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: FbSpace.item,
    children: [
      const Padding(padding: FbSpace.page, child: _Title()),
      Padding(
        padding: EdgeInsets.symmetric(
          horizontal: FbSpace.margin - MoodFace.airOf(48),
        ),
        child: MoodFaces(
          selected: null,
          onSelected: (level) => unawaited(saveMood(ref.read, level)),
        ),
      ),
    ],
  );
}

class _Answered extends ConsumerWidget {
  const _Answered(this.mood);

  final Mood mood;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final t = context.type;
    final c = context.colors;
    final note = mood.note;
    final isToldToSomebody =
        mood.isLow &&
        (ref.watch(meProvider)?.closeContactIds.isNotEmpty ?? false);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: FbSpace.page.copyWith(end: FbSpace.x2),
          // In large text the answer moves below the question.
          child: OverflowBar(
            alignment: MainAxisAlignment.spaceBetween,
            children: [
              const _Title(),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Semantics(
                    label: l10n.moodLevel(level: '${mood.level}'),
                    child: MoodFace(mood.level, size: 40),
                  ),
                  FbButton.quiet(
                    l10n.moodChange,
                    dense: true,
                    onPressed: () => unawaited(changeMood(context)),
                  ),
                ],
              ),
            ],
          ),
        ),
        if (isToldToSomebody)
          Padding(
            padding: FbSpace.page,
            child: Text(l10n.moodLow, style: t.caption.tinted(c.inkSoft)),
          ),
        FbTap(
          onTap: () => unawaited(changeMood(context, writing: true)),
          child: Padding(
            padding: FbSpace.page.add(const EdgeInsets.symmetric(vertical: 12)),
            child: note == null
                ? Text(l10n.moodNoteAdd, style: t.label)
                : Text(
                    l10n.moodQuote(note: note),
                    style: t.body.tinted(c.inkSoft),
                  ),
          ),
        ),
      ],
    );
  }
}

class _Title extends StatelessWidget {
  const _Title();

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Text(context.l10n.moodQuestion, style: context.type.heading),
  );
}
