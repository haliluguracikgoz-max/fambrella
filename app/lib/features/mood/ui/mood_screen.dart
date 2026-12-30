import 'dart:async';

import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/features/mood/data/mood_providers.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/features/mood/ui/mood_sheet.dart';
import 'package:fambrella/features/mood/ui/mood_week.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The week of everybody, what they said about a day of it, and the daily question.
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
          : _Question(
              showTitle: !isEmpty,
              // The sentence is offered in the list above, below the week.
              onAnswer: (level) =>
                  unawaited(answerMood(context, level, offersNote: false)),
            ),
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
class _Question extends StatelessWidget {
  const _Question({required this.showTitle, required this.onAnswer});

  final bool showTitle;
  final ValueChanged<int> onAnswer;

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      if (showTitle)
        Padding(
          padding: const EdgeInsets.only(bottom: FbSpace.item),
          child: Text(context.l10n.moodQuestion, style: context.type.heading),
        ),
      MoodFaces(size: 52, selected: null, onSelected: onAnswer),
      SizedBox(height: showTitle ? FbSpace.x1 : FbSpace.x6),
    ],
  );
}

class _Week extends ConsumerStatefulWidget {
  const _Week(this.moods);

  final List<Mood> moods;

  @override
  ConsumerState<_Week> createState() => _WeekState();
}

class _WeekState extends ConsumerState<_Week> {
  /// Null is today, also after midnight.
  DateTime? _chosen;

  @override
  Widget build(BuildContext context) {
    final family = ref.watch(familyNowProvider);
    if (family == null) return const SizedBox.shrink();
    final today = ref.watch(dayProvider);
    final days = daysUntil(today, count: 7);
    final chosen = days.contains(_chosen) ? _chosen! : today;
    final isToday = chosen == today;
    final people = [
      for (final member in family.meLast)
        if (member.isActive) member,
    ];
    final said = [
      for (final member in people)
        if (widget.moods.of(member.id, chosen) case Mood(:final note))
          if (note != null || (isToday && family.isMe(member))) (member, note),
    ];
    void change({bool writing = false}) =>
        unawaited(changeMood(context, writing: writing));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        MoodWeek(
          people: people,
          myId: family.myId,
          moods: widget.moods,
          days: days,
          chosen: chosen,
          onChoose: (day) =>
              setState(() => _chosen = day == today ? null : day),
          onPerson: (member) => unawaited(
            showMoodsOf(context, member, days: days, moods: widget.moods),
          ),
          onChange: change,
        ),
        AnimatedSize(
          duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
          curve: FbMotion.ease,
          alignment: Alignment.topCenter,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (said.isNotEmpty)
                Padding(
                  padding: FbSpace.page.copyWith(top: 28, bottom: 4),
                  child: Semantics(
                    header: true,
                    liveRegion: true,
                    child: Text(
                      nameOfDay(context, chosen, isToday: isToday),
                      style: context.type.heading,
                    ),
                  ),
                ),
              for (final (member, note) in said)
                _Sentence(
                  member,
                  note,
                  onTap: isToday && family.isMe(member)
                      ? () => change(writing: true)
                      : null,
                ),
            ],
          ),
        ),
        const SizedBox(height: FbSpace.group),
        const _Reminder(),
      ],
    );
  }
}

/// What somebody said about the day. My own line of today is also the way to add or to
/// change it.
class _Sentence extends StatelessWidget {
  const _Sentence(this.member, this.note, {this.onTap});

  final Member member;
  final String? note;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.type;
    final note = this.note;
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
                  child: Semantics(
                    label: member.name,
                    child: MemberAvatar(member, size: 28, showState: false),
                  ),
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
                        ? Text(context.l10n.moodNoteAdd, style: t.label)
                        : Text(context.format.isolate(note), style: t.body),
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
      if (enabled && !await ensureHealthConsent(context)) return;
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
        if (!context.mounted) return;
        if (e.details['consent'] == null || !context.isInFront) {
          return showFbToast(context, e.text(l10n));
        }
        // Taken back on another phone since.
        final agreed = await context.push<bool>(Links.healthConsent);
        if (agreed ?? false) await save(enabled: enabled, at: at);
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
