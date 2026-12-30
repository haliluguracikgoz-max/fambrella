import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/features/mood/ui/mood_faces.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart' show DateFormat;

/// Seven days of everybody as quiet strips, without a word of judgement. A tap in the
/// column of a day chooses it, and so does a finger that glides over the week.
class MoodWeek extends StatelessWidget {
  const MoodWeek({
    required this.people,
    required this.myId,
    required this.moods,
    required this.days,
    required this.chosen,
    required this.onChoose,
    required this.onPerson,
    required this.onChange,
    super.key,
  });

  /// One strip each, in this order.
  final List<Member> people;
  final String myId;
  final List<Mood> moods;

  /// The last one is today.
  final List<DateTime> days;
  final DateTime chosen;
  final ValueChanged<DateTime> onChoose;

  /// The face of a person was touched.
  final ValueChanged<Member> onPerson;

  /// Another answer for today. My face of today is the only one that can still change.
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, space) {
      final columns = _Columns(space.maxWidth, days.length);
      final isRtl = Directionality.of(context) == TextDirection.rtl;
      int columnAt(Offset at) =>
          columns.at(isRtl ? space.maxWidth - at.dx : at.dx);

      void choose(int column) {
        final day = days[column.clamp(0, days.length - 1)];
        if (day == chosen) return;
        HapticFeedback.selectionClick();
        onChoose(day);
      }

      return GestureDetector(
        behavior: HitTestBehavior.opaque,
        // A screen reader chooses with the names of the days.
        excludeFromSemantics: true,
        onHorizontalDragStart: (drag) => choose(columnAt(drag.localPosition)),
        onHorizontalDragUpdate: (drag) => choose(columnAt(drag.localPosition)),
        child: Column(
          children: [
            _SevenColumns(
              columns,
              children: [
                for (final (i, day) in days.indexed)
                  _DayName(
                    day,
                    isChosen: day == chosen,
                    onTap: () => choose(i),
                  ),
              ],
            ),
            for (final member in people)
              _Strip(
                member: member,
                isMe: member.id == myId,
                levels: {
                  for (final day in days) day: moods.of(member.id, day)?.level,
                },
                columns: columns,
                onTap: () => onPerson(member),
                onTapAt: (at) {
                  final column = columnAt(at);
                  column < 0 ? onPerson(member) : choose(column);
                },
                onChange: onChange,
              ),
          ],
        ),
      );
    },
  );
}

class _DayName extends StatelessWidget {
  const _DayName(this.day, {required this.isChosen, required this.onTap});

  final DateTime day;
  final bool isChosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final caption = context.type.caption;
    return Semantics(
      button: true,
      selected: isChosen,
      label: context.format.day(day),
      excludeSemantics: true,
      onTap: onTap,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(2, 6, 2, 6),
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              context.format.shortWeekday(day),
              textScaler: MediaQuery.textScalerOf(
                context,
              ).clamp(maxScaleFactor: 1.15),
              style: isChosen
                  ? caption.copyWith(fontWeight: FontWeight.w600)
                  : caption.tinted(context.colors.inkSoft),
            ),
          ),
        ),
      ),
    );
  }
}

/// The week of one person.
class _Strip extends StatelessWidget {
  const _Strip({
    required this.member,
    required this.isMe,
    required this.levels,
    required this.columns,
    required this.onTap,
    required this.onTapAt,
    required this.onChange,
  });

  final Member member;
  final bool isMe;
  final Map<DateTime, int?> levels;
  final _Columns columns;

  /// By a screen reader, which knows no columns.
  final VoidCallback onTap;
  final ValueChanged<Offset> onTapAt;
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Stack(
      children: [
        Semantics(
          button: true,
          label: isMe ? l10n.coreNameYou(name: member.name) : member.name,
          value: [
            for (final MapEntry(key: day, value: level) in levels.entries)
              l10n.moodDaySpoken(
                day: context.format.day(day),
                mood: level == null
                    ? l10n.moodNoDay
                    : l10n.moodLevel(level: '$level'),
              ),
          ].join('. '),
          excludeSemantics: true,
          onTap: onTap,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTapUp: (tap) => onTapAt(tap.localPosition),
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
                  columns,
                  children: [
                    for (final MapEntry(key: day, value: level)
                        in levels.entries)
                      if (level == null)
                        const _NoAnswer()
                      else
                        MoodFace(
                          level,
                          size: _Columns.face,
                          isLit: isMe && day == levels.keys.last,
                        ),
                  ],
                ),
              ],
            ),
          ),
        ),
        if (isMe && levels.values.last != null)
          // From its column to the edge of the screen.
          PositionedDirectional(
            start: columns.start + (levels.length - 1) * columns.width,
            end: 0,
            top: 0,
            bottom: 0,
            child: Semantics(
              button: true,
              label: l10n.moodChangeToday,
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: onChange,
              ),
            ),
          ),
      ],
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
class _Columns {
  factory _Columns(double space, int count) {
    const words = FbSpace.margin + 44 + FbSpace.item;
    final disc = face - 2 * MoodFace.airOf(face);
    final width = (space - words - FbSpace.margin - disc) / (count - 1);
    return _Columns._(start: words - (width - disc) / 2, width: width);
  }

  const _Columns._({required this.start, required this.width});

  static const face = 30.0;

  /// Where the first one starts.
  final double start;
  final double width;

  /// Which one is at [x], counted from where one starts to read. Below zero: none.
  int at(double x) => ((x - start) / width).floor();
}

class _SevenColumns extends StatelessWidget {
  const _SevenColumns(this.columns, {required this.children});

  final _Columns columns;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsetsDirectional.only(start: columns.start),
    child: Row(
      children: [
        for (final child in children)
          SizedBox(
            width: columns.width,
            child: Center(heightFactor: 1, child: child),
          ),
      ],
    ),
  );
}

/// The week of one person with their sentences, the newest first.
Future<void> showMoodsOf(
  BuildContext context,
  Member member, {
  required List<DateTime> days,
  required List<Mood> moods,
}) => showFbSheet<void>(
  context,
  builder: (context) {
    final l10n = context.l10n;
    final said = [for (final day in days.reversed) ?moods.of(member.id, day)];
    return FbSheet(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
          child: Row(
            spacing: FbSpace.item,
            children: [
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(member.name, style: context.type.title),
                ),
              ),
              MemberAvatar(member, size: 44, showState: false),
            ],
          ),
        ),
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
            subtitle: switch (mood.note) {
              null => l10n.moodLevel(level: '${mood.level}'),
              final note => context.format.isolate(note),
            },
          ),
        if (said.isEmpty)
          Padding(
            padding: FbSpace.page,
            child: Text(
              l10n.moodNothing,
              style: context.type.body.tinted(context.colors.inkSoft),
            ),
          ),
      ],
    );
  },
);

/// "Bugün", otherwise the day alone: "Salı".
String nameOfDay(BuildContext context, DateTime day, {required bool isToday}) {
  final format = context.format;
  return format.sentence(
    isToday
        ? context.l10n.coreToday
        : DateFormat.EEEE(format.language.code).format(day),
  );
}
