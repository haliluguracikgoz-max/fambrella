import 'package:clock/clock.dart';
import 'package:fambrella/features/calendar/data/calendar_providers.dart';
import 'package:fambrella/features/calendar/data/family_event.dart';
import 'package:fambrella/features/calendar/ui/event_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The days below the month, each with what happens on it.
class Agenda extends StatelessWidget {
  const Agenda({required this.days, super.key});

  /// None when nothing happens in the whole month.
  final List<({DateTime day, List<FamilyEvent> events})> days;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (days.isEmpty) _Nothing(context.l10n.calendarNothingMonth, above: 24),
      for (final (i, (:day, :events)) in days.indexed) ...[
        Padding(
          padding: FbSpace.page.copyWith(top: i == 0 ? 20 : 24, bottom: 2),
          child: Semantics(
            header: true,
            child: Text(
              context.format.sentence(context.format.longDay(day)),
              style: context.type.heading,
            ),
          ),
        ),
        if (events.isEmpty) _Nothing(context.l10n.calendarNothing, above: 10),
        for (final event in events)
          _Entry(event, day: day, key: ValueKey((event.id, event.day, day))),
      ],
    ],
  );
}

class _Nothing extends StatelessWidget {
  const _Nothing(this.words, {required this.above});

  final String words;
  final double above;

  @override
  Widget build(BuildContext context) => Padding(
    padding: FbSpace.page.copyWith(top: above, bottom: 10),
    child: Text(words, style: context.type.body.tinted(context.colors.inkSoft)),
  );
}

class _Entry extends ConsumerWidget {
  const _Entry(this.event, {required this.day, super.key});

  final FamilyEvent event;
  final DateTime day;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final family = ref.watch(familyNowProvider);
    final people = peopleOf(event, family);
    final whose = birthdayOf(event, family);
    final icon = event.kind == EventKind.birthday
        ? FbIcons.cake
        : FbIcons.calendarBlank;
    final faces = switch (people) {
      [] => null,
      [final member] => MemberAvatar(member, size: 28, showState: false),
      _ => FbAvatarStack(
        max: 5,
        people: [
          for (final member in people)
            (
              name: member.name,
              colorIndex: member.colorIndex,
              photoUrl: member.photoUrl,
            ),
        ],
      ),
    };
    void open() => context.push(eventLink(event));
    final hasTime = !event.isAllDay && event.firstDay == day;
    final row = hasTime
        ? FbTimeRow(
            time: context.format.clock(event.start),
            title: event.title,
            detail: context.details(event),
            state: event.isOver(clock.now())
                ? FbTimeState.past
                : FbTimeState.open,
            trailing: faces,
            onTap: open,
          )
        : FbTimeRow.running(
            icon: whose == null ? icon : null,
            leading: whose == null
                ? null
                : MemberAvatar(whose, size: 28, showState: false),
            isLit: false,
            title: event.title,
            detail: context.details(event),
            trailing: whose == null
                ? faces
                : Icon(icon, size: 20, color: context.colors.inkSoft),
            onTap: open,
          );
    return Semantics(
      hint: people.isEmpty
          ? null
          : context.format.names([
              for (final member in people) member.firstName,
            ], max: people.length),
      child: row,
    );
  }
}
