import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

const _face = 30.0;

/// From the margin to the first face.
const _lead = 44.0 + FbSpace.item;

/// The names of the seven days above the strips. Today stands out.
class MoodWeekdays extends StatelessWidget {
  const MoodWeekdays(this.days, {super.key});

  final List<DateTime> days;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final caption = context.type.caption;
    // Every strip says its days itself.
    return ExcludeSemantics(
      child: _SevenColumns(
        children: [
          for (final day in days)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 2),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  context.format.shortWeekday(day),
                  textScaler: MediaQuery.textScalerOf(
                    context,
                  ).clamp(maxScaleFactor: 1.15),
                  style: day == days.last
                      ? caption.copyWith(fontWeight: FontWeight.w600)
                      : caption.tinted(c.inkSoft),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Seven days of one person as a quiet strip, without a word of judgement.
class MoodStrip extends StatelessWidget {
  const MoodStrip({
    required this.member,
    required this.days,
    required this.moods,
    required this.onTap,
    this.isMe = false,
    super.key,
  });

  final Member member;
  final List<DateTime> days;
  final List<Mood> moods;
  final VoidCallback onTap;
  final bool isMe;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final levels = [for (final day in days) moods.of(member.id, day)?.level];
    return Semantics(
      button: true,
      label: isMe ? l10n.coreNameYou(name: member.name) : member.name,
      value: [
        for (final (i, day) in days.indexed)
          l10n.moodDaySpoken(
            day: context.format.day(day),
            mood: switch (levels[i]) {
              final level? => l10n.moodLevel(level: '$level'),
              null => l10n.moodNoDay,
            },
          ),
      ].join('. '),
      excludeSemantics: true,
      onTap: onTap,
      child: FbTap(
        onTap: onTap,
        child: Stack(
          alignment: AlignmentDirectional.centerStart,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: FbSpace.margin,
                vertical: 8,
              ),
              child: MemberAvatar(member, size: 44, showState: false),
            ),
            _SevenColumns(
              children: [
                for (final (i, level) in levels.indexed)
                  if (level == null)
                    const _NoAnswer()
                  else
                    MoodFace(
                      level,
                      size: _face,
                      isLit: isMe && i == levels.length - 1,
                    ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Not a gap that wants to be filled, only a dot.
class _NoAnswer extends StatelessWidget {
  const _NoAnswer();

  @override
  Widget build(BuildContext context) => Container(
    width: 6,
    height: 6,
    decoration: BoxDecoration(
      color: context.colors.isDark
          ? const Color(0xFF3A4763)
          : const Color(0xFFC3CAD8),
      shape: BoxShape.circle,
    ),
  );
}

/// Equal columns whose first and last disc stand exactly on the line of the words and
/// on the margin.
class _SevenColumns extends StatelessWidget {
  const _SevenColumns({required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, space) {
      const start = FbSpace.margin + _lead;
      final disc = _face - 2 * MoodFace.airOf(_face);
      final column =
          (space.maxWidth - start - FbSpace.margin - disc) /
          (children.length - 1);
      final over = (column - disc) / 2;
      return Padding(
        padding: EdgeInsetsDirectional.only(
          start: start - over,
          end: FbSpace.margin - over,
        ),
        child: Row(
          children: [
            for (final child in children)
              Expanded(child: Center(heightFactor: 1, child: child)),
          ],
        ),
      );
    },
  );
}

/// The week of one person with their sentences, newest first.
Future<void> showMoodsOf(
  BuildContext context,
  Member member, {
  required List<DateTime> days,
  required List<Mood> moods,
  VoidCallback? onChange,
}) => showFbSheet<void>(
  context,
  builder: (context) {
    final l10n = context.l10n;
    final said = [for (final day in days.reversed) ?moods.of(member.id, day)];
    return FbSheet(
      title: member.name,
      message: said.isEmpty ? l10n.moodNothing : null,
      actions: [
        if (onChange != null)
          FbButton(
            l10n.moodChangeToday,
            onPressed: () {
              Navigator.of(context).pop();
              onChange();
            },
          ),
      ],
      children: [
        for (final mood in said)
          FbRow(
            leading: SizedBox(
              width: 44,
              child: Align(
                alignment: AlignmentDirectional.centerStart,
                child: MoodFace(mood.level, size: 40),
              ),
            ),
            title: context.format.sentence(context.format.day(mood.day)),
            subtitle: mood.note ?? l10n.moodLevel(level: '${mood.level}'),
            strong: true,
          ),
      ],
    );
  },
);
