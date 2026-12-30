import 'package:fambrella/features/calendar/data/event_draft.dart';
import 'package:fambrella/features/calendar/data/event_writes.dart';
import 'package:fambrella/features/calendar/data/rhythm.dart';
import 'package:fambrella/features/calendar/ui/event_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// How long it takes: the usual lengths with one tap, everything else by its end.
Future<void> askLength(BuildContext context, EventDraft draft) =>
    showFbSheet<void>(
      context,
      builder: (context) {
        final l10n = context.l10n;
        final format = context.format;
        void choose(VoidCallback change) {
          change();
          Navigator.pop(context);
        }

        Future<void> chooseEnd() async {
          final end = draft.end ?? draft.start;
          if (draft.isAllDay) {
            final day = await showFbDatePicker(
              context,
              initial: end,
              first: draft.day,
              title: l10n.calendarLastDay,
            );
            if (day == null || !context.mounted) return;
            choose(() => draft.days = daysBetween(draft.day, day) + 1);
          } else {
            final time = await showFbTimePicker(
              context,
              initial: TimeOfDay.fromDateTime(end),
              title: l10n.calendarEnd,
            );
            if (time == null || !context.mounted) return;
            final day = draft.day;
            final chosen = DateTime(
              day.year,
              day.month,
              day.day,
              time.hour,
              time.minute,
            );
            // What ends earlier than it begins ends on the next day.
            final length = chosen.difference(draft.start);
            choose(
              () => draft.length = length.isNegative
                  ? length + const Duration(days: 1)
                  : length,
            );
          }
        }

        return FbSheet(
          title: l10n.calendarHowLong,
          children: [
            Padding(
              padding: FbSpace.page,
              child: FbChips(
                children: [
                  for (final minutes in const [15, 30, 45, 60, 90, 120, 180])
                    FbChip(
                      label: format.duration(Duration(minutes: minutes)),
                      selected:
                          !draft.isAllDay && draft.length?.inMinutes == minutes,
                      onTap: () => choose(
                        () => draft
                          ..isAllDay = false
                          ..length = Duration(minutes: minutes),
                      ),
                    ),
                  FbChip(
                    label: l10n.calendarAllDay,
                    selected: draft.isAllDay && draft.days == 1,
                    onTap: () => choose(
                      () => draft
                        ..isAllDay = true
                        ..days = 1,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: FbSpace.x2),
            FbRow(
              title: draft.isAllDay ? l10n.calendarLastDay : l10n.calendarEnd,
              value: switch (draft.end) {
                null => null,
                final end when draft.isAllDay => format.shortDate(end),
                final end => format.clock(end),
              },
              onTap: chooseEnd,
            ),
          ],
        );
      },
    );

/// When the phones ring before it. Several are possible. [close] are the people who may
/// be told as well, because an elder has an appointment.
Future<void> askReminders(
  BuildContext context,
  EventDraft draft, {
  required List<Member> close,
}) => showFbSheet<void>(
  context,
  builder: (context) => StatefulBuilder(
    builder: (context, setState) {
      final l10n = context.l10n;
      final format = context.format;
      final chosen = draft.remindMin;
      final usual = draft.isAllDay
          ? const {0, 1440, 2880, 10080}
          : const {0, 10, 30, 60, 120, 1440, 2880, 10080};
      return FbSheet(
        title: l10n.calendarWhenRemind,
        message: draft.isAllDay
            ? l10n.calendarRemindHour(
                time: format.clock(DateTime(2000, 1, 1, 9)),
              )
            : null,
        actions: [
          FbButton(l10n.coreDone, onPressed: () => Navigator.pop(context)),
        ],
        children: [
          Padding(
            padding: FbSpace.page,
            child: FbChips(
              children: [
                for (final minutes in {...usual, ...chosen}.toList()..sort())
                  FbChip(
                    label: context.reminders({
                      minutes,
                    }, isAllDay: draft.isAllDay)!,
                    selected: chosen.contains(minutes),
                    onTap: () => setState(() {
                      if (chosen.contains(minutes)) {
                        draft.remindMin = chosen.difference({minutes});
                      } else if (chosen.length < 5) {
                        draft.remindMin = {...chosen, minutes};
                      }
                    }),
                  ),
              ],
            ),
          ),
          if (close.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: FbSpace.x2),
              child: FbSwitchRow(
                title: l10n.calendarTellClose,
                subtitle: format.names([
                  for (final member in close) member.firstName,
                ]),
                value: draft.tellClose && chosen.isNotEmpty,
                onChanged: chosen.isEmpty
                    ? null
                    : (value) => setState(() => draft.tellClose = value),
              ),
            ),
        ],
      );
    },
  ),
);

/// Whether it happens again, and until when.
Future<void> askRepetition(BuildContext context, EventDraft draft) =>
    showFbSheet<void>(
      context,
      builder: (context) => StatefulBuilder(
        builder: (context, setState) {
          final l10n = context.l10n;
          final until = draft.until;
          Future<void> chooseLastDay() async {
            final day = await showFbDatePicker(
              context,
              initial: until ?? addDays(draft.day, 90),
              first: draft.day,
              title: l10n.calendarLastDay,
            );
            if (day != null) setState(() => draft.until = day);
          }

          return FbSheet(
            title: l10n.calendarHowOften,
            actions: [
              FbButton(l10n.coreDone, onPressed: () => Navigator.pop(context)),
            ],
            children: [
              FbGroup(
                indent: FbSpace.margin,
                children: [
                  for (final every in Every.values)
                    FbChoiceRow(
                      title: context.rhythm(every),
                      selected: draft.every == every,
                      onTap: () => setState(() => draft.every = every),
                    ),
                ],
              ),
              if (draft.every != Every.none)
                Padding(
                  padding: FbSpace.page.copyWith(top: FbSpace.x4),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Semantics(
                        header: true,
                        child: Text(
                          l10n.calendarUntilWhen,
                          style: context.type.caption.tinted(
                            context.colors.inkSoft,
                          ),
                        ),
                      ),
                      const SizedBox(height: 2),
                      FbChips(
                        children: [
                          FbChip(
                            label: l10n.calendarForever,
                            selected: until == null,
                            onTap: () => setState(() => draft.until = null),
                          ),
                          FbChip(
                            label: until == null
                                ? l10n.coreChooseDate
                                : context.format.shortDate(until),
                            selected: until != null,
                            onTap: chooseLastDay,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
            ],
          );
        },
      ),
    );

/// Which times of something that repeats are meant. Null when the person closes it.
Future<Scope?> askScope(
  BuildContext context, {
  required String title,
  required Set<Scope> scopes,
}) => showFbSheet<Scope>(
  context,
  builder: (context) {
    final l10n = context.l10n;
    return FbSheet(
      title: title,
      children: [
        FbGroup(
          indent: FbSpace.margin,
          children: [
            for (final scope in scopes)
              FbRow(
                title: switch (scope) {
                  Scope.one => l10n.calendarOnlyThis,
                  Scope.following => l10n.calendarFollowing,
                  Scope.all => l10n.calendarAll,
                },
                chevron: false,
                onTap: () => Navigator.pop(context, scope),
              ),
          ],
        ),
      ],
    );
  },
);
