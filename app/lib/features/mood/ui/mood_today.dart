import 'dart:async';

import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/features/mood/data/mood_providers.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/features/mood/ui/mood_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Below the list of "Bugün": the question, and once it is answered only the answer.
/// Both lead to the week of everybody.
class MoodToday extends ConsumerWidget {
  const MoodToday({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mine = ref.watch(myMoodProvider);
    void openWeek() => unawaited(context.push(Links.mood));
    return AnimatedSize(
      duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
      curve: FbMotion.ease,
      alignment: Alignment.topCenter,
      child: mine == null
          ? _Question(
              onAnswer: (level) => unawaited(answerMood(context, level)),
              onTap: openWeek,
            )
          : _Answered(mine, onTap: openWeek),
    );
  }
}

class _Question extends StatelessWidget {
  const _Question({required this.onAnswer, required this.onTap});

  final ValueChanged<int> onAnswer;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SizedBox(height: FbSpace.group - FbSpace.item),
      FbTap(
        onTap: onTap,
        child: const Padding(
          padding: EdgeInsets.symmetric(
            horizontal: FbSpace.margin,
            vertical: FbSpace.item,
          ),
          child: _Title(),
        ),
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
  const _Answered(this.mood, {required this.onTap});

  final Mood mood;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final note = mood.note;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: FbSpace.group),
        FbTap(
          onTap: onTap,
          child: Padding(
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
