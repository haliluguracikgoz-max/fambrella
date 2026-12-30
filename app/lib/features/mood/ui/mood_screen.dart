import 'dart:async';

import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/features/mood/data/mood_providers.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/features/mood/ui/mood_sheet.dart';
import 'package:fambrella/features/mood/ui/mood_week.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The week of everybody, what they said today, and the daily question.
class MoodScreen extends ConsumerWidget {
  const MoodScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final week = ref.watch(weekMoodsProvider);
    final moods = week.hasError ? null : week.valueOrNull?.value;
    final isEmpty = moods?.isEmpty ?? false;
    return FbPage(
      title: isEmpty ? null : l10n.moodWeekTitle,
      onRefresh: ref.read(weekMoodsProvider.notifier).refresh,
      bottom: moods == null || ref.watch(myMoodProvider) != null
          ? null
          : _Question(showTitle: !isEmpty),
      body: FbData(
        value: week,
        onRetry: ref.read(weekMoodsProvider.notifier).refresh,
        isEmpty: (moods) => moods.isEmpty,
        empty: FbEmpty(
          picture: 'mood',
          title: l10n.moodQuestion,
          body: l10n.moodIntro,
        ),
        builder: (context, moods) => _Week(moods),
      ),
    );
  }
}

/// Stays at the lower edge until I have answered.
class _Question extends ConsumerWidget {
  const _Question({required this.showTitle});

  final bool showTitle;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      if (showTitle)
        Padding(
          padding: const EdgeInsets.only(bottom: FbSpace.item),
          child: Text(context.l10n.moodQuestion, style: context.type.heading),
        ),
      MoodFaces(
        size: 52,
        selected: null,
        onSelected: (level) => unawaited(saveMood(ref.read, level)),
      ),
      SizedBox(height: showTitle ? FbSpace.x1 : FbSpace.x6),
    ],
  );
}

class _Week extends ConsumerWidget {
  const _Week(this.moods);

  final List<Mood> moods;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    if (family == null) return const SizedBox.shrink();
    final days = daysUntil(ref.watch(dayProvider), count: 7);
    final people = family.meLast.where((m) => m.status == MemberStatus.active);
    void change({bool writing = false}) =>
        unawaited(changeMood(context, writing: writing));

    final today = [
      for (final member in people)
        if (moods.of(member.id, days.last) case final mood?)
          if (mood.note != null || family.isMe(member)) (member, mood),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        MoodWeekdays(days),
        const SizedBox(height: 6),
        for (final member in people)
          MoodStrip(
            member: member,
            days: days,
            moods: moods,
            isMe: family.isMe(member),
            onTap: () => unawaited(
              showMoodsOf(
                context,
                member,
                days: days,
                moods: moods,
                onChange: family.isMe(member) ? change : null,
              ),
            ),
          ),
        if (today.isNotEmpty) ...[
          Padding(
            padding: FbSpace.page.copyWith(top: 28, bottom: 4),
            child: Semantics(
              header: true,
              child: Text(
                context.format.sentence(l10n.coreToday),
                style: context.type.heading,
              ),
            ),
          ),
          for (final (member, mood) in today)
            _Sentence(
              member,
              mood.note,
              onTap: family.isMe(member) ? () => change(writing: true) : null,
            ),
        ],
        const SizedBox(height: FbSpace.group),
        const _Reminder(),
      ],
    );
  }
}

/// What somebody said about today. My own line is also the way to add one.
class _Sentence extends StatelessWidget {
  const _Sentence(this.member, this.note, {this.onTap});

  final Member member;
  final String? note;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    // The face stands beside the first line, whatever its size.
    final line = 28 * context.textScale.clamp(1.0, 2.0);
    return MergeSemantics(
      child: FbTap(
        onTap: onTap,
        child: Padding(
          padding: FbSpace.page.add(const EdgeInsets.symmetric(vertical: 8)),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: 44,
                height: line,
                child: Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: MemberAvatar(member, size: 28, showState: false),
                ),
              ),
              const SizedBox(width: FbSpace.item),
              Expanded(
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: line),
                  child: Align(
                    alignment: AlignmentDirectional.centerStart,
                    heightFactor: 1,
                    child: note == null
                        ? Text(
                            context.l10n.moodNoteAdd,
                            style: context.type.label,
                          )
                        : Text(note!, style: context.type.body),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Reminder extends ConsumerWidget {
  const _Reminder();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final read = ref.watch(moodReminderProvider);
    final reminder = read.hasError ? null : read.valueOrNull?.value;
    if (reminder == null) return const SizedBox.shrink();

    Future<void> save({bool enabled = true, TimeOfDay? at}) async {
      try {
        await saveMoodReminder(
          ref,
          MoodReminder(
            enabled: enabled,
            hour: at?.hour ?? reminder.hour,
            minute: at?.minute ?? reminder.minute,
          ),
        );
      } on ApiError catch (e) {
        if (context.mounted) showFbToast(context, e.text(l10n));
      }
    }

    Future<void> chooseTime() async {
      final time = await showFbTimePicker(
        context,
        initial: TimeOfDay(hour: reminder.hour, minute: reminder.minute),
      );
      if (time != null) await save(at: time);
    }

    return FbGroup(
      children: [
        FbSwitchRow(
          icon: FbIcons.bell,
          title: l10n.moodReminder,
          value: reminder.enabled,
          onChanged: (on) => unawaited(save(enabled: on)),
        ),
        if (reminder.enabled)
          FbRow(
            icon: FbIcons.clock,
            title: l10n.moodReminderTime,
            value: context.format.clock(
              DateTime(2000, 1, 1, reminder.hour, reminder.minute),
            ),
            onTap: () => unawaited(chooseTime()),
          ),
      ],
    );
  }
}
