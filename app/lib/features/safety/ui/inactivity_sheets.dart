import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// After how long without movement [member] is asked, by day from when to when, and off
/// for a while.
Future<void> chooseInactivity(BuildContext context, Member member) async {
  final wantsOff = await showFbSheet<bool>(
    context,
    builder: (_) => _HoursSheet(member),
  );
  if (wantsOff != true || !context.mounted) return;
  await showFbSheet<void>(context, builder: (_) => _OffSheet(member));
}

class _HoursSheet extends ConsumerStatefulWidget {
  const _HoursSheet(this.member);

  final Member member;

  @override
  ConsumerState<_HoursSheet> createState() => _HoursSheetState();
}

class _HoursSheetState extends ConsumerState<_HoursSheet> with FbSending {
  static const _choices = [2, 3, 4, 6, 8];

  /// Null until somebody has touched anything here.
  Inactivity? _draft;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final member = widget.member;
    final isMine = ref.watch(meProvider)?.id == member.id;
    final settings = ref.watch(safetyProvider(member.id)).valueOrNull?.value;
    if (settings == null) return const FbSheet(children: [FbSkeletonRows()]);
    final saved = settings.inactivity;
    final still = _draft ?? saved;
    final isOn = saved.worksOn(ref.watch(dayProvider));
    final hours = {..._choices, saved.hours}.toList()..sort();
    return FbSheet(
      title: isMine ? l10n.safetyMyHours : l10n.safetyHours,
      actions: [
        if (problem case final problem?) FbProblem(problem),
        FbButton(
          isOn ? l10n.coreSave : l10n.safetySwitchOn,
          busy: isSending,
          onPressed: still.fits
              ? () => unawaited(_save(settings, still.watching()))
              : null,
        ),
        if (isOn)
          FbButton.quiet(
            l10n.safetySwitchOffForNow,
            onPressed: isSending ? null : () => Navigator.of(context).pop(true),
          ),
      ],
      children: [
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(20, 20, 20, 12),
          child: FbSegments<int>(
            options: {for (final n in hours) n: format.number(n)},
            value: still.hours,
            onChanged: isSending
                ? null
                : (n) => setState(() => _draft = still.watching(hours: n)),
          ),
        ),
        Padding(
          padding: FbSpace.page,
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: FbSpace.item,
            children: [
              Text(l10n.safetyEveryDay, style: context.type.body),
              Row(
                mainAxisSize: MainAxisSize.min,
                spacing: FbSpace.x2,
                children: [
                  _Clock(
                    title: l10n.safetyFrom,
                    time: still.from,
                    onChanged: (time) =>
                        setState(() => _draft = still.watching(from: time)),
                  ),
                  ExcludeSemantics(
                    child: Text(
                      '–',
                      style: context.type.body.tinted(context.colors.inkSoft),
                    ),
                  ),
                  _Clock(
                    title: l10n.safetyTo,
                    time: still.to,
                    onChanged: (time) =>
                        setState(() => _draft = still.watching(to: time)),
                  ),
                ],
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(20, 12, 20, 0),
          child: Semantics(
            liveRegion: true,
            child: Text(
              still.fits
                  ? l10n.safetyFirstQuestion(
                      time: _clock(context, still.firstQuestion),
                    )
                  : l10n.safetyTooShort(n: still.hours),
              style: context.type.caption.tinted(
                still.fits ? context.colors.inkSoft : context.colors.warn,
              ),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(20, 8, 20, 0),
          child: Text(
            isMine ? l10n.safetyMyCounts : l10n.safetyCounts,
            style: context.type.caption.tinted(context.colors.inkSoft),
          ),
        ),
      ],
    );
  }

  Future<void> _save(SafetySettings settings, Inactivity next) async {
    final isSaved = await send(
      () => changeSafety(ref, widget.member.id, settings.withInactivity(next)),
    );
    if (isSaved && mounted) closeFbSheet(context);
  }
}

String _clock(BuildContext context, TimeOfDay time) =>
    context.format.clock(DateTime(2000, 1, 1, time.hour, time.minute));

class _Clock extends StatelessWidget {
  const _Clock({
    required this.title,
    required this.time,
    required this.onChanged,
  });

  final String title;
  final TimeOfDay time;
  final ValueChanged<TimeOfDay> onChanged;

  @override
  Widget build(BuildContext context) => FbChip(
    label: _clock(context, time),
    onTap: () => unawaited(_pick(context)),
  );

  Future<void> _pick(BuildContext context) async {
    final picked = await showFbTimePicker(context, initial: time, title: title);
    if (picked != null && context.mounted) onChanged(picked);
  }
}

enum _Off { day, week, always }

class _OffSheet extends ConsumerStatefulWidget {
  const _OffSheet(this.member);

  final Member member;

  @override
  ConsumerState<_OffSheet> createState() => _OffSheetState();
}

class _OffSheetState extends ConsumerState<_OffSheet> with FbSending {
  _Off _off = _Off.week;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final member = widget.member;
    final isMine = ref.watch(meProvider)?.id == member.id;
    final settings = ref.watch(safetyProvider(member.id)).valueOrNull?.value;
    if (settings == null) return const FbSheet(children: [FbSkeletonRows()]);
    final today = ref.watch(dayProvider);
    DateTime? until(_Off off) => switch (off) {
      _Off.day => DateTime(today.year, today.month, today.day + 1),
      _Off.week => DateTime(today.year, today.month, today.day + 7),
      _Off.always => null,
    };
    Widget choice(_Off off, String title, String means) => FbChoiceRow(
      title: title,
      subtitle: means,
      selected: off == _off,
      onTap: isSending ? null : () => setState(() => _off = off),
    );
    return FbSheet(
      title: l10n.safetyUntilWhen,
      actions: [
        if (problem case final problem?) FbProblem(problem),
        FbButton(
          switch (_off) {
            _Off.day => l10n.safetyOffOneDay,
            _Off.week => l10n.safetyOffOneWeek,
            _Off.always => l10n.safetyOff,
          },
          busy: isSending,
          onPressed: () => unawaited(_save(settings, until(_off))),
        ),
      ],
      children: [
        const SizedBox(height: FbSpace.item),
        choice(_Off.day, l10n.safetyOneDay, l10n.safetyAgainTomorrow),
        choice(
          _Off.week,
          l10n.safetyOneWeek,
          l10n.safetyAgainOn(day: format.longDay(until(_Off.week)!)),
        ),
        choice(_Off.always, l10n.safetyUntilIDo, l10n.safetyNotByItself),
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(20, 12, 20, 0),
          child: Text(
            isMine
                ? l10n.safetyNobodyLearnsMine
                : l10n.safetyNobodyLearns(name: format.isolate(member.name)),
            style: context.type.caption.tinted(context.colors.inkSoft),
          ),
        ),
      ],
    );
  }

  Future<void> _save(SafetySettings settings, DateTime? until) async {
    final next = settings.withInactivity(
      settings.inactivity.pausing(until: until),
    );
    final isSaved = await send(() => changeSafety(ref, widget.member.id, next));
    if (isSaved && mounted) closeFbSheet(context);
  }
}
