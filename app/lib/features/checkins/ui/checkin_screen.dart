import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/features/checkins/ui/answer_page.dart';
import 'package:fambrella/features/checkins/ui/answered_page.dart';
import 'package:fambrella/features/checkins/ui/asked_page.dart';
import 'package:fambrella/features/checkins/ui/parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One question, from the side one sees it: the answer it waits for, or what has become
/// of it.
class CheckinScreen extends ConsumerStatefulWidget {
  const CheckinScreen({required this.id, this.known, super.key});

  final String id;

  /// What is known before the server is asked, for example its answer to the question
  /// that was just sent.
  final Checkin? known;

  @override
  ConsumerState<CheckinScreen> createState() => _CheckinScreenState();
}

class _CheckinScreenState extends ConsumerState<CheckinScreen> {
  /// What stands on the page while a button waits.
  Checkin? _pressed;
  bool _saysOk = false;

  /// When the server took my "Yardım lazım", until it says who has heard it.
  DateTime? _calledAt;

  /// The question was open while I looked at it.
  bool _wasOpen = false;

  Future<void> _sayOk(Checkin question) async {
    setState(() {
      _pressed = question;
      _saysOk = true;
    });
    await sayOk(context, ref, question: question);
    if (!mounted) return;
    setState(() {
      _pressed = null;
      _saysOk = false;
      _calledAt = null;
    });
  }

  Future<void> _callForHelp(Checkin question) async {
    setState(() => _pressed = question);
    final hasIt = await callForHelp(context, ref, question.id);
    if (!mounted) return;
    setState(() {
      _pressed = null;
      _calledAt = hasIt ? clock.now() : null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final read = ref.watch(checkinProvider(widget.id));
    final family = ref.watch(familyProvider);
    final now = read.hasError ? null : read.valueOrNull;
    final question = _pressed ?? _latest(read);
    final people = family.hasError ? null : family.valueOrNull?.value;
    if (question == null || people == null) {
      return FbPage(
        body: FbData<Object>(
          value: question == null ? read : family,
          onRetry: question == null
              ? ref.read(checkinProvider(widget.id).notifier).refresh
              : ref.read(familyProvider.notifier).refresh,
          skeleton: const FbSkeletonRows(count: 4, avatar: false),
          builder: (_, _) => const SizedBox.shrink(),
        ),
      );
    }
    return AnimatedSwitcher(
      duration: context.reduceMotion ? Duration.zero : FbMotion.turn,
      switchInCurve: FbMotion.ease,
      switchOutCurve: FbMotion.ease,
      child: question.toId == people.myId
          ? _mine(_withCall(question, now?.at), people)
          : AskedPage(
              question: question,
              family: people,
              savedAt: (now?.isOffline ?? false) ? now!.at : null,
              onRefresh: ref.read(checkinProvider(widget.id).notifier).refresh,
            ),
    );
  }

  /// What the server said last, wherever we have it from.
  Checkin? _latest(AsyncValue<Cached<Checkin>> read) {
    if (read.error case ApiError(isGone: true)) return null;
    final listed = ref.watch(checkinsProvider);
    return (read.hasError ? null : read.valueOrNull?.value) ??
        listed.valueOrNull?.value.firstWhereOrNull(
          (one) => one.id == widget.id,
        ) ??
        widget.known;
  }

  Checkin _withCall(Checkin question, DateTime? askedServerAt) {
    final at = _calledAt;
    final isNews = at != null && (askedServerAt?.isAfter(at) ?? false);
    return at == null || isNews || question.isCallForHelp
        ? question
        : question.withHelp(at: at);
  }

  Widget _mine(Checkin question, FamilyState family) {
    void onOk() => unawaited(_sayOk(question));
    void onHelp() => unawaited(_callForHelp(question));
    final callsForHelp = _pressed != null && !_saysOk;
    if (question.isOpen) {
      _wasOpen = true;
      return PopScope(
        key: const ValueKey('open'),
        canPop: !callsForHelp,
        child: AnswerPage(
          question: question,
          family: family,
          saysOk: _saysOk,
          callsForHelp: callsForHelp,
          onOk: onOk,
          onHelp: onHelp,
        ),
      );
    }
    if (question.isCallForHelp) {
      return CalledPage(
        key: const ValueKey('help'),
        question: question,
        family: family,
        saysOk: _saysOk,
        onOk: onOk,
        onSos: () => unawaited(startSos(context, ref)),
      );
    }
    final page = question.endedBy == CheckinEnd.answer
        ? AnsweredPage(
            key: const ValueKey('ok'),
            question: question,
            family: family,
          )
        : EndedPage(
            key: const ValueKey('ended'),
            question: question,
            family: family,
            saysOk: _saysOk,
            callsForHelp: callsForHelp,
            onOk: onOk,
            onHelp: onHelp,
          );
    return _wasOpen && ref.watch(simpleModeProvider)
        ? _GoesByItself(key: const ValueKey('goes'), child: page)
        : page;
  }
}

/// In the big-button mode the question came up by itself, so its page goes by itself once
/// it is answered. Not after "Yardım lazım": there stands whom one can call.
class _GoesByItself extends StatefulWidget {
  const _GoesByItself({required this.child, super.key});

  final Widget child;

  @override
  State<_GoesByItself> createState() => _GoesByItselfState();
}

class _GoesByItselfState extends State<_GoesByItself> {
  Timer? _timer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // A screen reader needs longer than the eye.
    final seconds = MediaQuery.accessibleNavigationOf(context) ? 10 : 4;
    _timer ??= Timer(Duration(seconds: seconds), () {
      final isInFront = ModalRoute.of(context)?.isCurrent ?? true;
      if (isInFront) fbGoBack(context);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
