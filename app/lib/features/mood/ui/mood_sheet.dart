import 'dart:async';

import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/features/mood/data/mood_providers.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// My answer of today with one tap. The first one ever asks whether it may be stored.
/// Afterwards a message says who will see it. It [offersNote] once; where the page has a
/// place for the sentence anyway it does not.
Future<void> answerMood(
  BuildContext context,
  int level, {
  bool offersNote = true,
}) async {
  final read = ProviderScope.containerOf(context, listen: false).read;
  if (!await ensureHealthConsent(context)) return;
  final family = read(familyNowProvider);
  final isTold =
      Mood.isLow(level) &&
      family != null &&
      family.closeContactsOf(family.me).any((one) => !one.hearsNothing);
  await saveMood(read, level);
  if (!context.mounted) return;
  final l10n = context.l10n;
  showFbToast(
    context,
    isTold ? l10n.moodTold : l10n.moodSeen,
    actionLabel: offersNote ? l10n.moodNoteAdd : null,
    onAction: () {
      if (context.mounted) unawaited(changeMood(context, writing: true));
    },
  );
}

/// Opens the sheet for my answer of today: another face, a sentence, or no answer after
/// all. With [writing] the keyboard is there at once.
Future<void> changeMood(BuildContext context, {bool writing = false}) async {
  if (!await ensureHealthConsent(context) || !context.mounted) return;
  // "Geri al" can be tapped when what opened this sheet is gone.
  final read = ProviderScope.containerOf(context, listen: false).read;
  final before = read(myMoodProvider);
  final answer = await showFbSheet<_Answer>(
    context,
    builder: (_) => _MoodSheet(before: before, writing: writing),
  );
  if (answer == null) return;
  if (answer.level case final level?) {
    return saveMood(read, level, note: answer.note);
  }
  await removeMood(read);
  if (before == null || !context.mounted) return;
  showFbToast(
    context,
    context.l10n.moodRemoved,
    actionLabel: context.l10n.moodUndo,
    onAction: () => unawaited(saveMood(read, before.level, note: before.note)),
  );
}

/// Without a level: as if nothing had been said today.
typedef _Answer = ({int? level, String? note});

class _MoodSheet extends StatefulWidget {
  const _MoodSheet({required this.before, required this.writing});

  final Mood? before;
  final bool writing;

  @override
  State<_MoodSheet> createState() => _MoodSheetState();
}

class _MoodSheetState extends State<_MoodSheet> {
  static const _face = 52.0;

  late final _note = TextEditingController(text: widget.before?.note);
  late int? _level = widget.before?.level;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  void _close(_Answer answer) => Navigator.of(context).pop(answer);

  void _save() {
    final note = _note.text.trim();
    _close((level: _level, note: note.isEmpty ? null : note));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbSheet(
      title: l10n.moodQuestion,
      actions: [
        FbButton(l10n.coreSave, onPressed: _level == null ? null : _save),
        if (widget.before != null)
          FbButton.destructive(
            l10n.moodRemove,
            expand: true,
            onPressed: () => _close((level: null, note: null)),
          ),
      ],
      children: [
        Padding(
          padding: EdgeInsets.symmetric(
            horizontal: FbSpace.margin - MoodFace.airOf(_face),
          ),
          child: MoodFaces(
            size: _face,
            selected: _level,
            onSelected: (level) => setState(() => _level = level),
          ),
        ),
        const SizedBox(height: FbSpace.margin),
        Padding(
          padding: FbSpace.page,
          child: FbTextField(
            controller: _note,
            hint: l10n.moodNoteHint,
            spokenLabel: l10n.moodNote,
            helper: l10n.moodVisible,
            autofocus: widget.writing,
            maxLength: 280,
            minLines: 1,
            maxLines: 4,
            textInputAction: TextInputAction.done,
          ),
        ),
      ],
    );
  }
}
