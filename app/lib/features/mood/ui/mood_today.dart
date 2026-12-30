import 'dart:async';

import 'package:fambrella/features/mood/data/mood_providers.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Below the list of "Bugün": the question, and once it is answered only the answer.
class MoodToday extends ConsumerStatefulWidget {
  const MoodToday({super.key});

  @override
  ConsumerState<MoodToday> createState() => _MoodTodayState();
}

class _MoodTodayState extends ConsumerState<MoodToday> {
  bool _isChanging = false;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final mine = ref.watch(myMoodProvider);
    final isAsking = mine == null || _isChanging;
    final question = Text(l10n.moodQuestion, style: context.type.heading);
    return Padding(
      padding: FbSpace.page,
      child: AnimatedSize(
        duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
        curve: FbMotion.ease,
        alignment: AlignmentDirectional.topStart,
        child: isAsking
            ? Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: FbSpace.item,
                children: [
                  question,
                  MoodFaces(selected: mine?.level, onSelected: _save),
                ],
              )
            : Row(
                children: [
                  Expanded(child: question),
                  Semantics(
                    label: moodName(l10n, mine.level),
                    child: MoodFace(mine.level, size: 40),
                  ),
                  FbButton.quiet(
                    l10n.moodChange,
                    dense: true,
                    onPressed: () => setState(() => _isChanging = true),
                  ),
                ],
              ),
      ),
    );
  }

  void _save(int level) {
    unawaited(saveMood(ref, level));
    setState(() => _isChanging = false);
  }
}
