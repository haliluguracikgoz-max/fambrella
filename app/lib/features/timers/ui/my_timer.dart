import 'dart:async';

import 'package:fambrella/features/timers/data/timer.dart';
import 'package:fambrella/features/timers/data/timers.dart';
import 'package:fambrella/features/timers/ui/running_page.dart';
import 'package:fambrella/features/timers/ui/told_page.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// My own timer as it goes from quiet to loud: it runs, the time is up, others are told.
/// The answers stay where they are.
class MyTimer extends ConsumerStatefulWidget {
  const MyTimer({
    required this.timer,
    required this.family,
    required this.onStopped,
    super.key,
  });

  final SafetyTimer timer;
  final FamilyState family;

  /// The server has my "İyiyim".
  final VoidCallback onStopped;

  @override
  ConsumerState<MyTimer> createState() => _MyTimerState();
}

class _MyTimerState extends ConsumerState<MyTimer> {
  static const _more = 15;

  bool _saysOk = false;
  bool _extends = false;

  TimerActions get _actions => ref.read(timerActionsProvider);

  Future<void> _sayOk() async {
    setState(() => _saysOk = true);
    try {
      final hasIt = await _actions.done(widget.timer);
      if (hasIt && mounted) widget.onStopped();
    } on ApiError catch (error) {
      _explain(error);
    } finally {
      if (mounted) setState(() => _saysOk = false);
    }
  }

  Future<void> _extend() async {
    setState(() => _extends = true);
    try {
      await _actions.extend(widget.timer, minutes: _more);
    } on ApiError catch (error) {
      _explain(error);
    } finally {
      if (mounted) setState(() => _extends = false);
    }
  }

  void _explain(ApiError error) {
    if (!mounted) return;
    // The buttons have to be pressed again, so it stands above them.
    showFbToast(
      context,
      error.text(context.l10n),
      above: 2 * (FbSize.tallButton + FbSpace.item) + FbSpace.item,
    );
  }

  @override
  Widget build(BuildContext context) => FbLiveBuilder(
    every: const Duration(seconds: 1),
    builder: (context) {
      final timer = widget.timer;
      final family = widget.family;
      void onOk() => unawaited(_sayOk());
      final actions = [
        FbButton(
          context.l10n.timersOk,
          tall: true,
          busy: _saysOk,
          onPressed: _extends ? null : onOk,
        ),
        FbButton.outline(
          context.l10n.timersMore,
          tall: true,
          busy: _extends,
          onPressed: _saysOk ? null : () => unawaited(_extend()),
        ),
      ];
      return AnimatedSwitcher(
        duration: context.reduceMotion ? Duration.zero : FbMotion.turn,
        switchInCurve: FbMotion.ease,
        switchOutCurve: FbMotion.ease,
        child: switch (timer.phaseAt(context.format.now)) {
          TimerPhase.running => RunningPage(
            key: const ValueKey('running'),
            timer: timer,
            family: family,
            actions: actions,
          ),
          TimerPhase.due => DuePage(
            key: const ValueKey('due'),
            timer: timer,
            family: family,
            actions: actions,
          ),
          TimerPhase.alerted => ToldPage(
            key: const ValueKey('told'),
            timer: timer,
            family: family,
            saysOk: _saysOk,
            onOk: onOk,
          ),
          TimerPhase.over => StoppedPage(
            key: const ValueKey('over'),
            timer: timer,
          ),
        },
      );
    },
  );
}
