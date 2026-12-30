import 'dart:async';

import 'package:fambrella/features/checkins/data/paths.dart';
import 'package:fambrella/features/checkins/data/question_words.dart';
import 'package:fambrella/features/checkins/data/running_sos.dart';
import 'package:fambrella/features/checkins/ui/parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Nermin henüz yanıt vermedi": what has become of a question, step by step, and what
/// comes next. Calling is always the better way, so it is the main action.
class AskedPage extends ConsumerWidget {
  const AskedPage({
    required this.question,
    required this.family,
    this.savedAt,
    this.onRefresh,
    super.key,
  });

  final Checkin question;
  final FamilyState family;

  /// Without internet: how old this is.
  final DateTime? savedAt;
  final Future<void> Function()? onRefresh;

  @override
  Widget build(BuildContext context, WidgetRef ref) => FbLiveBuilder(
    builder: (context) {
      final format = context.format;
      final words = QuestionWords(question, family, format);
      final isToday = DateUtils.isSameDay(
        question.askedAt.toLocal(),
        format.now,
      );
      final buttons = _buttons(context, ref, words.person);
      return FbPage(
        title: words.title,
        subtitle: isToday
            ? null
            : format.sentence(format.day(question.askedAt)),
        onRefresh: onRefresh,
        bottom: buttons.isEmpty
            ? null
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                spacing: FbSpace.item,
                children: buttons,
              ),
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (savedAt case final at?)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
                child: FbOfflineNote(since: at),
              ),
            for (final step in words.steps)
              FbTimeRow(
                time: format.clock(step.at),
                title: step.text,
                detail: step.detail,
                state: step.state,
                trailing: facesOf(step.people),
              ),
          ],
        ),
      );
    },
  );

  List<Widget> _buttons(BuildContext context, WidgetRef ref, Member? person) {
    if (person == null || !person.isActive) return const [];
    final l10n = context.l10n;
    final iAsked = question.fromIds.contains(family.myId);
    final hasTold = question.told.isNotEmpty;
    final call = canCall(person)
        ? FbButton(
            l10n.checkinsCall,
            icon: FbIcons.phone,
            onPressed: () => callPerson(person),
          )
        : null;

    if (question.isOpen) {
      return [
        ?call,
        if (iAsked && !hasTold)
          _Change(
            l10n.checkinsTakeBack,
            isQuiet: true,
            action: () =>
                ref.read(checkinActionsProvider).takeBack(question.id),
            // Whoever does not ask any more may not see the question any more.
            after: (context) {
              showFbToast(context, l10n.checkinsYouTookBack);
              fbGoBack(context);
            },
          )
        else
          _Change(
            l10n.checkinsSettle,
            action: () => ref.read(checkinActionsProvider).settle(question.id),
          ),
      ];
    }
    return switch (question) {
      Checkin(endedBy: CheckinEnd.sos) => [
        if (ref.watch(runningSosProvider(person.id)) case final sos?)
          FbButton.emergency(
            l10n.checkinsOpenSos,
            onPressed: () => unawaited(context.push(sos)),
          )
        else
          ?call,
      ],
      Checkin(state: CheckinState.help) => [
        ?call,
        FbButton.outline(
          l10n.checkinsShowOnMap,
          icon: FbIcons.mapPin,
          onPressed: () => unawaited(context.push(Links.member(person.id))),
        ),
      ],
      Checkin(state: CheckinState.ok) => const [],
      _ => [
        FbButton.outline(
          l10n.checkinsAskAgain,
          onPressed: () => context.pushReplacement(askPath(person.id)),
        ),
      ],
    };
  }
}

/// A button that changes the question on the server, now or visibly not.
class _Change extends StatefulWidget {
  const _Change(
    this.label, {
    required this.action,
    this.after,
    this.isQuiet = false,
  });

  final String label;
  final Future<void> Function() action;
  final void Function(BuildContext context)? after;
  final bool isQuiet;

  @override
  State<_Change> createState() => _ChangeState();
}

class _ChangeState extends State<_Change> {
  bool _isBusy = false;

  Future<void> _run() async {
    setState(() => _isBusy = true);
    await orSay(context, () async {
      await widget.action();
      if (mounted) widget.after?.call(context);
    });
    if (mounted) setState(() => _isBusy = false);
  }

  @override
  Widget build(BuildContext context) => widget.isQuiet
      ? FbButton.quiet(
          widget.label,
          expand: true,
          busy: _isBusy,
          onPressed: _run,
        )
      : FbButton.outline(widget.label, busy: _isBusy, onPressed: _run);
}
