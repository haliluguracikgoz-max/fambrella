import 'dart:async';

import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/features/mood/data/mood_providers.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/features/mood/ui/mood_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Below the list of "Bugün": the question, and once it is answered only the answer.
/// Below both the way to the week, as soon as somebody in the family is in it.
class MoodToday extends ConsumerWidget {
  const MoodToday({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mine = ref.watch(myMoodProvider);
    final hasWeek = ref.watch(
      weekMoodsProvider.select(
        (week) => week.valueOrNull?.value.isNotEmpty ?? false,
      ),
    );
    return AnimatedSize(
      duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
      curve: FbMotion.ease,
      alignment: Alignment.topCenter,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (mine == null)
            _Question(
              onAnswer: (level) => unawaited(answerMood(context, level)),
            )
          else
            _Answered(mine),
          if (hasWeek)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: Padding(
                // The words begin at the margin, the button around them earlier.
                padding: const EdgeInsets.symmetric(
                  horizontal: FbSpace.margin - 14,
                  vertical: FbSpace.x1,
                ),
                child: FbButton.quiet(
                  context.l10n.moodWeekTitle,
                  dense: true,
                  onPressed: () => unawaited(context.push(Links.mood)),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _Question extends StatelessWidget {
  const _Question({required this.onAnswer});

  final ValueChanged<int> onAnswer;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Padding(
        padding: EdgeInsetsDirectional.fromSTEB(
          FbSpace.margin,
          FbSpace.group,
          FbSpace.margin,
          FbSpace.item,
        ),
        child: _Title(),
      ),
      Padding(
        padding: EdgeInsets.symmetric(
          horizontal: FbSpace.margin - MoodFace.airOf(48),
        ),
        child: MoodFaces(selected: null, onSelected: onAnswer),
      ),
    ],
  );
}

class _Answered extends StatelessWidget {
  const _Answered(this.mood);

  final Mood mood;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final note = mood.note;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: FbSpace.group),
        Padding(
          padding: const EdgeInsetsDirectional.only(
            start: FbSpace.margin,
            end: FbSpace.margin - 14,
          ),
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
        if (note != null)
          FbTap(
            onTap: () => unawaited(changeMood(context, writing: true)),
            child: Padding(
              padding: FbSpace.page.add(
                const EdgeInsets.symmetric(vertical: 12),
              ),
              child: Text(
                context.format.isolate(l10n.moodQuote(note: note)),
                style: context.type.body.tinted(context.colors.inkSoft),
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
