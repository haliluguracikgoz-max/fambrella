import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Seven days of one person, with the note of today.
class MoodWeek extends StatelessWidget {
  const MoodWeek({
    required this.member,
    required this.days,
    required this.moods,
    this.isMe = false,
    super.key,
  });

  final Member member;
  final List<DateTime> days;
  final List<Mood> moods;
  final bool isMe;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final t = context.type;
    final c = context.colors;
    final note = moods.of(member.id, days.last)?.note ?? '';
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.item,
        children: [
          Row(
            spacing: FbSpace.item,
            children: [
              MemberAvatar(member, size: 36, showState: false),
              Expanded(
                child: Text(
                  isMe ? l10n.coreNameYou(name: member.name) : member.name,
                  style: t.label,
                ),
              ),
            ],
          ),
          Row(
            children: [
              for (final day in days) Expanded(child: _day(context, day)),
            ],
          ),
          if (note.isNotEmpty) Text(note, style: t.body.tinted(c.inkSoft)),
        ],
      ),
    );
  }

  Widget _day(BuildContext context, DateTime day) {
    final c = context.colors;
    final l10n = context.l10n;
    final mood = moods.of(member.id, day);
    return Semantics(
      label: l10n.moodDaySpoken(
        day: context.format.longDay(day),
        mood: mood == null ? l10n.moodNoDay : moodName(l10n, mood.level),
      ),
      excludeSemantics: true,
      child: Column(
        spacing: FbSpace.x1,
        children: [
          SizedBox.square(
            dimension: 32,
            child: mood == null
                ? Center(
                    child: Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: c.line,
                        shape: BoxShape.circle,
                      ),
                    ),
                  )
                : MoodFace(mood.level, size: 32),
          ),
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              context.format.shortWeekday(day),
              style: context.type.caption.tinted(c.inkSoft),
            ),
          ),
        ],
      ),
    );
  }
}
