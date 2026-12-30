import 'dart:async';

import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/features/mood/data/mood_providers.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/features/mood/ui/mood_week.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// My mood of today, the week of everybody, and the daily question.
class MoodScreen extends ConsumerWidget {
  const MoodScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final days = daysUntil(ref.watch(dayProvider), count: 7);
    return FbPage(
      title: l10n.moodQuestion,
      onRefresh: ref.read(weekMoodsProvider.notifier).refresh,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const _MyMood(),
          const SizedBox(height: FbSpace.group),
          FbData(
            value: ref.watch(weekMoodsProvider),
            onRetry: ref.read(weekMoodsProvider.notifier).refresh,
            builder: (context, moods) => FbGroup.plain(
              title: l10n.moodWeek,
              footer: l10n.moodVisible,
              children: [
                for (final member in family?.active ?? const <Member>[])
                  MoodWeek(
                    member: member,
                    isMe: family!.isMe(member),
                    days: days,
                    moods: moods,
                  ),
              ],
            ),
          ),
          const SizedBox(height: FbSpace.group),
          const _Reminder(),
        ],
      ),
    );
  }
}

/// The faces, and a note once a face is chosen.
class _MyMood extends ConsumerWidget {
  const _MyMood();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mood = ref.watch(myMoodProvider);
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.x4,
        children: [
          MoodFaces(
            selected: mood?.level,
            onSelected: (level) => unawaited(saveMood(ref, level)),
          ),
          if (mood != null) _Note(mood),
        ],
      ),
    );
  }
}

/// Saves itself when the field or the page is left.
class _Note extends ConsumerStatefulWidget {
  const _Note(this.mood);

  final Mood mood;

  @override
  ConsumerState<_Note> createState() => _NoteState();
}

class _NoteState extends ConsumerState<_Note> {
  late final TextEditingController _text;
  final _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _text = TextEditingController(text: widget.mood.note);
    _focus.addListener(() {
      if (!_focus.hasFocus) _save();
    });
  }

  @override
  void didUpdateWidget(_Note old) {
    super.didUpdateWidget(old);
    // Written on another phone in the meantime.
    final note = widget.mood.note ?? '';
    if (note != (old.mood.note ?? '') && !_focus.hasFocus) _text.text = note;
  }

  @override
  void deactivate() {
    // The last moment at which `ref` may be used.
    _save();
    super.deactivate();
  }

  @override
  void dispose() {
    _focus.dispose();
    _text.dispose();
    super.dispose();
  }

  void _save() {
    final note = _text.text.trim();
    if (note == (widget.mood.note ?? '')) return;
    unawaited(saveMood(ref, widget.mood.level, note: note));
  }

  @override
  Widget build(BuildContext context) => FbTextField(
    controller: _text,
    focusNode: _focus,
    label: context.l10n.moodNote,
    hint: context.l10n.moodNoteHint,
    maxLength: 280,
    textInputAction: TextInputAction.done,
  );
}

class _Reminder extends ConsumerWidget {
  const _Reminder();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final reminder = ref.watch(moodReminderProvider).valueOrNull?.value;
    if (reminder == null) return const SizedBox.shrink();

    Future<void> save(MoodReminder next) async {
      try {
        await saveMoodReminder(ref, next);
      } on ApiError catch (e) {
        if (context.mounted) showFbToast(context, e.text(l10n));
      }
    }

    return FbGroup(
      children: [
        FbSwitchRow(
          icon: FbIcons.bell,
          title: l10n.moodReminder,
          value: reminder.enabled,
          onChanged: (on) => unawaited(
            save(
              MoodReminder(
                enabled: on,
                hour: reminder.hour,
                minute: reminder.minute,
              ),
            ),
          ),
        ),
        if (reminder.enabled)
          FbRow(
            icon: FbIcons.clock,
            title: l10n.moodReminderTime,
            value: context.format.clock(
              DateTime(2000, 1, 1, reminder.hour, reminder.minute),
            ),
            onTap: () async {
              final time = await showFbTimePicker(
                context,
                initial: TimeOfDay(
                  hour: reminder.hour,
                  minute: reminder.minute,
                ),
              );
              if (time == null) return;
              await save(
                MoodReminder(
                  enabled: true,
                  hour: time.hour,
                  minute: time.minute,
                ),
              );
            },
          ),
      ],
    );
  }
}
