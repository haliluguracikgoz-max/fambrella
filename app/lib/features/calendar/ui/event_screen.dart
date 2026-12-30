import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/calendar/data/calendar_providers.dart';
import 'package:fambrella/features/calendar/data/event_draft.dart';
import 'package:fambrella/features/calendar/data/event_writes.dart';
import 'package:fambrella/features/calendar/data/family_event.dart';
import 'package:fambrella/features/calendar/ui/event_sheets.dart';
import 'package:fambrella/features/calendar/ui/event_words.dart';
import 'package:fambrella/features/calendar/ui/people_picker.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One event, or a new one. There is no page for changing things: whoever may change
/// something touches it.
class EventScreen extends ConsumerWidget {
  const EventScreen(EventLink this.link, {super.key}) : day = null;

  /// A new one, on [day] if the person has chosen one. Answers with the day it is on.
  const EventScreen.add({this.day, super.key}) : link = null;

  final EventLink? link;
  final DateTime? day;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final link = this.link;
    final family = ref.watch(familyNowProvider);
    if (link == null) {
      return family == null
          ? const _Waiting()
          : _EventPage(family: family, day: day);
    }
    final answer = ref.watch(eventProvider(link));
    final event = answer.hasError ? null : answer.valueOrNull?.value;
    if (event != null && family != null) {
      return _EventPage(family: family, event: event);
    }
    return !answer.hasError
        ? const _Waiting()
        : FbPage(
            body: FbData(
              value: answer,
              onRetry: () => ref.invalidate(eventProvider(link)),
              builder: (_, _) => const SizedBox(),
            ),
          );
  }
}

class _Waiting extends StatelessWidget {
  const _Waiting();

  @override
  Widget build(BuildContext context) => const FbPage(
    body: FbSkeletonPulse(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 12, 20, 0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 20,
          children: [
            FbSkeleton(width: 180, height: 24),
            FbSkeleton(width: 240),
            FbSkeleton(width: 140),
          ],
        ),
      ),
    ),
  );
}

class _EventPage extends ConsumerStatefulWidget {
  const _EventPage({required this.family, this.event, this.day});

  final FamilyState family;
  final FamilyEvent? event;
  final DateTime? day;

  @override
  ConsumerState<_EventPage> createState() => _EventPageState();
}

class _EventPageState extends ConsumerState<_EventPage> {
  late EventDraft _draft;
  final _title = TextEditingController();
  final _place = TextEditingController();
  final _notes = TextEditingController();
  bool _isLeaving = false;

  FamilyState get _family => widget.family;

  @override
  void initState() {
    super.initState();
    _begin();
  }

  @override
  void didUpdateWidget(_EventPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Somebody else has changed it. What this person is changing right now stays.
    if (widget.event != null && !_draft.isTouched) _begin();
  }

  void _begin() {
    _draft = switch (widget.event) {
      final event? => EventDraft.of(event),
      null => EventDraft.fresh(
        now: clock.now(),
        birthdays: BirthdayWords(_family),
        day: widget.day,
      ),
    };
    for (final (field, text) in [
      (_title, _draft.title),
      (_place, _draft.place),
      (_notes, _draft.notes),
    ]) {
      if (field.text != text) field.text = text;
    }
  }

  @override
  void dispose() {
    _title.dispose();
    _place.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _ask(
    Future<void> Function(BuildContext context, EventDraft draft) question,
  ) async {
    FocusScope.of(context).unfocus();
    await question(context, _draft);
    if (mounted) setState(() {});
  }

  Future<void> _askDay() async {
    FocusScope.of(context).unfocus();
    final day = await showFbDatePicker(
      context,
      initial: _draft.day,
      title: context.l10n.coreChooseDate,
    );
    if (day != null && mounted) setState(() => _draft.day = day);
  }

  Future<void> _askTime() async {
    FocusScope.of(context).unfocus();
    final time = await showFbTimePicker(
      context,
      initial: _draft.time,
      title: context.l10n.coreChooseTime,
    );
    if (time != null && mounted) setState(() => _draft.time = time);
  }

  Future<void> _save() async {
    final l10n = context.l10n;
    final writer = ref.read(calendarWriterProvider);
    final event = widget.event;
    final changes = _draft.changes;
    if (event == null) {
      await writer.add(changes);
      if (!mounted) return;
      // Whoever comes from the calendar sees it there.
      if (widget.day == null) showFbToast(context, l10n.calendarAdded);
    } else {
      final scope = event.repeats
          ? await askScope(
              context,
              title: l10n.calendarWhichChange,
              // One time alone has no rhythm.
              scopes: changes.containsKey('repeat')
                  ? const {Scope.following, Scope.all}
                  : const {Scope.one, Scope.following, Scope.all},
            )
          : Scope.all;
      if (scope == null) return;
      await writer.change(event, changes, scope);
    }
    _leave(_draft.day);
  }

  Future<void> _remove(FamilyEvent event) async {
    final l10n = context.l10n;
    final Scope? scope;
    if (event.repeats) {
      scope = await askScope(
        context,
        title: l10n.calendarWhichDelete,
        scopes: const {Scope.one, Scope.following, Scope.all},
      );
    } else {
      final isSure = await confirmFb(
        context,
        title: l10n.calendarDeleteTitle,
        message: l10n.calendarDeleteBody,
        action: l10n.coreDelete,
        destructive: true,
      );
      scope = isSure ? Scope.all : null;
    }
    if (scope == null || !mounted) return;
    // First away from the page, otherwise it says that the event is gone.
    _leave();
    await ref.read(calendarWriterProvider).remove(event, scope);
  }

  Future<void> _askToLeave() async {
    final l10n = context.l10n;
    final isSure = await confirmFb(
      context,
      title: l10n.calendarLeaveTitle,
      action: l10n.calendarLeave,
      destructive: true,
    );
    if (isSure) _leave();
  }

  void _leave([DateTime? day]) {
    if (!mounted) return;
    setState(() => _isLeaving = true);
    // The page may only close once it has been built with that.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (day != null && context.canPop()) {
        context.pop(day);
      } else {
        fbGoBack(context);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final event = widget.event;
    final mayEdit = event == null || mayChange(event, _family.me);
    return PopScope(
      canPop: _isLeaving || !_draft.isTouched,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) unawaited(_askToLeave());
      },
      child: FbPage(
        actions: [
          if (event != null && mayEdit)
            FbIconButton(
              FbIcons.trash,
              label: l10n.coreDelete,
              onPressed: () => _remove(event),
            ),
        ],
        bottom: event == null || _draft.isTouched
            ? FbButton(
                event == null ? l10n.calendarAdd : l10n.coreSave,
                onPressed: _draft.canBeSaved ? _save : null,
              )
            : null,
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _TitleField(
              controller: _title,
              isNew: event == null,
              onChanged: mayEdit
                  ? (text) => setState(() => _draft.title = text)
                  : null,
            ),
            if (mayEdit) ..._changeable(context) else ..._readOnly(context),
          ],
        ),
      ),
    );
  }

  List<Widget> _changeable(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final draft = _draft;
    final reminders = context.reminders(
      draft.remindMin,
      isAllDay: draft.isAllDay,
    );
    final repetition = context.repetition(draft.every, draft.until);
    final soft = context.colors.inkSoft;
    final alsoTold = _closeToElders();
    return [
      Padding(
        padding: FbSpace.page,
        child: FbChips(
          children: [
            FbChip(
              label: format.sentence(format.day(draft.day)),
              onTap: _askDay,
            ),
            if (!draft.isAllDay)
              FbChip(label: format.clock(draft.start), onTap: _askTime),
            FbChip(
              label:
                  context.length(
                    draft.length,
                    isAllDay: draft.isAllDay,
                    days: draft.days,
                  ) ??
                  l10n.calendarLength,
              onTap: () => _ask(askLength),
            ),
          ],
        ),
      ),
      const SizedBox(height: 18),
      PeoplePicker(
        family: _family,
        members: [
          for (final member in _family.meLast)
            if (member.isActive) member,
        ],
        chosen: draft.memberIds,
        onChanged: (chosen) => setState(() => draft.memberIds = chosen),
      ),
      if (draft.kind == EventKind.birthday)
        Padding(
          padding: FbSpace.page.copyWith(top: 6),
          child: Text(
            l10n.calendarWhoseBirthday,
            style: context.type.caption.tinted(soft),
          ),
        ),
      const SizedBox(height: 14),
      FbGroup(
        children: [
          _WordsRow(
            icon: FbIcons.mapPin,
            controller: _place,
            hint: l10n.calendarPlace,
            maxLength: 200,
            onChanged: (text) => setState(() => draft.place = text),
          ),
          FbRow(
            icon: FbIcons.bell,
            title: reminders ?? l10n.calendarReminder,
            titleColor: reminders == null ? soft : null,
            chevron: false,
            onTap: () => _ask(askReminders),
          ),
          if (alsoTold.isNotEmpty)
            FbSwitchRow(
              icon: FbIcons.usersThree,
              title: l10n.calendarTellClose,
              subtitle: format.names([
                for (final member in alsoTold) member.firstName,
              ]),
              value: draft.tellClose,
              onChanged: (value) => setState(() => draft.tellClose = value),
            ),
          FbRow(
            icon: FbIcons.repeat,
            title: repetition ?? l10n.calendarRepeat,
            titleColor: repetition == null ? soft : null,
            chevron: false,
            onTap: () => _ask(askRepetition),
          ),
          _WordsRow(
            icon: FbIcons.note,
            controller: _notes,
            hint: l10n.calendarNote,
            maxLength: 2000,
            hasLines: true,
            onChanged: (text) => setState(() => draft.notes = text),
          ),
        ],
      ),
    ];
  }

  /// The close contacts of the elders who have this appointment, without those who are
  /// there anyway.
  List<Member> _closeToElders() {
    if (_draft.kind != EventKind.appointment) return const [];
    final close = {
      for (final member in _family.active)
        if (member.role == Role.elder && _draft.memberIds.contains(member.id))
          ...member.closeContactIds,
    }.difference(_draft.memberIds);
    return [
      for (final member in _family.meLast)
        if (close.contains(member.id)) member,
    ];
  }

  List<Widget> _readOnly(BuildContext context) {
    final format = context.format;
    final FamilyEvent(:start, :end, :firstDay, :lastDay, :isAllDay) =
        widget.event!;
    final when = firstDay != lastDay
        ? isAllDay
              ? '${format.shortDate(start)} \u2013 ${format.shortDate(end!)}'
              : '${format.moment(start)} \u2013 ${format.moment(end!)}'
        : [
            format.sentence(format.day(start)),
            if (!isAllDay)
              end == null ? format.clock(start) : format.clockRange(start, end),
          ].join(', ');
    final repetition = context.repetition(_draft.every, _draft.until);
    final people = [
      for (final member in _family.meLast)
        if (_draft.memberIds.contains(member.id)) member,
    ];
    return [
      Padding(
        padding: FbSpace.page,
        child: Text(
          when,
          style: context.type.body.tinted(context.colors.inkSoft),
        ),
      ),
      if (people.isNotEmpty) ...[
        const SizedBox(height: 18),
        PeoplePicker(
          family: _family,
          members: people,
          chosen: _draft.memberIds,
          onChanged: null,
        ),
      ],
      const SizedBox(height: 14),
      FbGroup(
        children: [
          if (_draft.place.isNotEmpty)
            FbRow(icon: FbIcons.mapPin, title: _draft.place),
          if (repetition != null)
            FbRow(icon: FbIcons.repeat, title: repetition),
          if (_draft.notes.isNotEmpty)
            FbRow(icon: FbIcons.note, title: _draft.notes),
        ],
      ),
    ];
  }
}

/// The title of the page, typed in its place.
class _TitleField extends StatelessWidget {
  const _TitleField({
    required this.controller,
    required this.isNew,
    required this.onChanged,
  });

  final TextEditingController controller;
  final bool isNew;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final style = context.type.title;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
      child: onChanged == null
          ? Semantics(header: true, child: Text(controller.text, style: style))
          : TextField(
              controller: controller,
              onChanged: onChanged,
              autofocus: isNew,
              style: style,
              cursorColor: context.colors.rain,
              maxLines: null,
              maxLength: 120,
              buildCounter:
                  (
                    _, {
                    required currentLength,
                    required isFocused,
                    maxLength,
                  }) => null,
              keyboardType: TextInputType.text,
              textInputAction: TextInputAction.done,
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration.collapsed(
                hintText: context.l10n.calendarNew,
                hintStyle: style.tinted(context.colors.inkSoft),
              ),
            ),
    );
  }
}

/// A row in which one writes. It looks like the rows that are touched.
class _WordsRow extends StatefulWidget {
  const _WordsRow({
    required this.icon,
    required this.controller,
    required this.hint,
    required this.maxLength,
    required this.onChanged,
    this.hasLines = false,
  });

  final IconData icon;
  final TextEditingController controller;
  final String hint;
  final int maxLength;
  final ValueChanged<String> onChanged;

  /// Enter begins a new line instead of ending the writing.
  final bool hasLines;

  @override
  State<_WordsRow> createState() => _WordsRowState();
}

class _WordsRowState extends State<_WordsRow> {
  final _focus = FocusNode();

  @override
  void dispose() {
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final style = context.type.body;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: _focus.requestFocus,
      excludeFromSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 16,
          children: [
            SizedBox(
              height: 24 * context.textScale,
              child: ListenableBuilder(
                listenable: widget.controller,
                builder: (context, _) => Icon(
                  widget.icon,
                  color: widget.controller.text.isEmpty ? c.inkSoft : c.ink,
                ),
              ),
            ),
            Expanded(
              child: TextField(
                controller: widget.controller,
                focusNode: _focus,
                onChanged: widget.onChanged,
                style: style,
                cursorColor: c.rain,
                cursorWidth: 1.5,
                maxLines: null,
                maxLength: widget.maxLength,
                buildCounter:
                    (
                      _, {
                      required currentLength,
                      required isFocused,
                      maxLength,
                    }) => null,
                keyboardType: widget.hasLines
                    ? TextInputType.multiline
                    : TextInputType.text,
                textInputAction: widget.hasLines
                    ? TextInputAction.newline
                    : TextInputAction.done,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration.collapsed(
                  hintText: widget.hint,
                  hintStyle: style.tinted(c.inkSoft),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
