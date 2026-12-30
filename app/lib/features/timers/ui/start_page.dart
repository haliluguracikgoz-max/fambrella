import 'dart:async';

import 'package:fambrella/features/timers/data/timer.dart';
import 'package:fambrella/features/timers/data/timers.dart';
import 'package:fambrella/features/timers/ui/parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

/// "30 dakika içinde “İyiyim” demezsen Mehmet ve Nermin haber alır": what will happen
/// stands in the title, and everything below it changes that sentence.
class StartPage extends ConsumerStatefulWidget {
  const StartPage({required this.family, required this.onStarted, super.key});

  final FamilyState family;
  final ValueChanged<SafetyTimer> onStarted;

  @override
  ConsumerState<StartPage> createState() => _StartPageState();
}

class _StartPageState extends ConsumerState<StartPage> {
  static const _quick = [15, 30, 60];

  final _note = TextEditingController();

  /// The same for every try, so that a try that did arrive never starts a second timer.
  final _requestId = const Uuid().v4();

  late Set<String> _chosen = {
    for (final member in firstToHear(widget.family, widget.family.me))
      if (!member.hearsNothing) member.id,
  };
  int _minutes = 30;
  bool _isOther = false;
  bool _isSending = false;
  String? _problem;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  List<Member> get _people => [
    for (final member in activeOf(_chosen, widget.family))
      if (!member.hearsNothing) member,
  ];

  Future<void> _start() async {
    final l10n = context.l10n;
    final note = _note.text.trim();
    setState(() {
      _isSending = true;
      _problem = null;
    });
    try {
      final timer = await ref
          .read(timerActionsProvider)
          .start(
            requestId: _requestId,
            minutes: _minutes,
            alertIds: [for (final member in _people) member.id],
            note: note.isEmpty ? null : note,
          );
      if (mounted) widget.onStarted(timer);
    } on ApiError catch (error) {
      if (!mounted) return;
      setState(() {
        _isSending = false;
        _problem = switch (error.code) {
          ApiErrorCode.offline => l10n.timersNotStarted,
          // No answer came back: it may run all the same.
          ApiErrorCode.timeout => l10n.timersUnsure,
          _ => error.text(l10n),
        };
      });
    }
  }

  Future<void> _chooseTime(int choice) async {
    if (choice > 0) {
      setState(() {
        _minutes = choice;
        _isOther = false;
      });
      return;
    }
    final minutes = await showFbSheet<int>(
      context,
      builder: (_) => _HowLong(initial: _minutes),
    );
    if (minutes == null || !mounted) return;
    setState(() {
      _minutes = minutes;
      _isOther = !_quick.contains(minutes);
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final people = _people;
    final time = ChangeableTitle.changeable(
      format.spokenDuration(Duration(minutes: _minutes)),
    );
    final others = widget.family.active.length - 1;
    final off = [
      for (final member in widget.family.active)
        if (member.hearsNothing && !widget.family.isMe(member)) member,
    ];
    return FbPage(
      bottom: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.item,
        children: [
          if (_problem case final problem?) FbProblem(problem),
          FbButton(
            l10n.timersStart,
            busy: _isSending,
            onPressed: people.isEmpty ? null : () => unawaited(_start()),
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
            child: ChangeableTitle(
              people.isEmpty
                  ? l10n.timersForWhom(time: time)
                  : l10n.timersSentence(
                      n: people.length,
                      time: time,
                      names: ChangeableTitle.changeable(
                        namesOf(people, format),
                      ),
                    ),
            ),
          ),
          Padding(
            padding: FbSpace.page,
            child: FbSegments<int>(
              options: {
                for (final minutes in _quick)
                  minutes: l10n.coreMinutes(n: minutes),
                0: l10n.timersOther,
              },
              value: _isOther ? 0 : _minutes,
              onChanged: (choice) => unawaited(_chooseTime(choice)),
            ),
          ),
          const SizedBox(height: 28),
          if (off.length < others)
            PeoplePicker(
              family: widget.family,
              chosen: _chosen,
              withMe: false,
              withAppOff: false,
              onChanged: (chosen) => setState(() => _chosen = chosen),
            ),
          if (off.length <= 2)
            for (final member in off)
              Padding(
                padding: const EdgeInsets.only(top: FbSpace.item),
                child: FbRow(
                  leading: MemberAvatar(member),
                  title: l10n.timersCannotHear(
                    name: format.isolate(member.name),
                  ),
                  subtitle: l10n.coreAppOff,
                  trailing: canCall(member) ? CallButton(member) : null,
                ),
              )
          else
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              child: Text(
                l10n.timersAppOff(n: off.length, names: namesOf(off, format)),
                style: context.type.caption.copyWith(
                  color: context.colors.inkSoft,
                ),
              ),
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 28, 20, 20),
            child: FbTextField(
              controller: _note,
              hint: l10n.timersWhat,
              spokenLabel: l10n.timersWhat,
              helper: l10n.timersTheySee(
                rest: people.length < others ? 'some' : 'none',
              ),
              maxLength: 200,
              minLines: 1,
              maxLines: 3,
              enabled: !_isSending,
            ),
          ),
        ],
      ),
    );
  }
}

/// Hours and minutes for "Başka", twelve hours at most.
class _HowLong extends StatefulWidget {
  const _HowLong({required this.initial});

  final int initial;

  @override
  State<_HowLong> createState() => _HowLongState();
}

class _HowLongState extends State<_HowLong> {
  static const _longest = 12 * 60;
  static const _step = 5;

  late int _hours = widget.initial ~/ 60;
  late int _minutes = widget.initial % 60 ~/ _step * _step;

  int get _all => (_hours * 60 + _minutes).clamp(0, _longest);

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    return FbSheet(
      title: l10n.timersHowLong,
      // More than twelve hours do not fit, so what counts is said.
      message: _all == 0
          ? null
          : format.spokenDuration(Duration(minutes: _all)),
      actions: [
        FbButton(
          l10n.coreDone,
          onPressed: _all == 0 ? null : () => Navigator.of(context).pop(_all),
        ),
      ],
      children: [
        FbWheels(
          wheels: [
            FbWheel(
              label: l10n.coreHour,
              count: 13,
              initial: _hours,
              text: format.number,
              onChanged: (value) => setState(() => _hours = value),
            ),
            FbWheel(
              label: l10n.coreMinute,
              count: 60 ~/ _step,
              initial: _minutes ~/ _step,
              text: (value) => '${value * _step}'.padLeft(2, '0'),
              onChanged: (value) => setState(() => _minutes = value * _step),
            ),
          ],
        ),
      ],
    );
  }
}
