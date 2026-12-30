import 'package:collection/collection.dart';
import 'package:fambrella/features/timers/data/timer.dart';
import 'package:fambrella/features/timers/data/timers.dart';
import 'package:fambrella/features/timers/ui/my_timer.dart';
import 'package:fambrella/features/timers/ui/told_page.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One timer, where a notification leads: mine, or that of somebody who chose me.
class TimerScreen extends ConsumerStatefulWidget {
  const TimerScreen({required this.id, super.key});

  final String id;

  @override
  ConsumerState<TimerScreen> createState() => _TimerScreenState();
}

class _TimerScreenState extends ConsumerState<TimerScreen> {
  bool _isStopped = false;

  @override
  Widget build(BuildContext context) {
    final read = ref.watch(timerProvider(widget.id));
    final family = ref.watch(familyProvider);
    final now = read.hasError ? null : read.valueOrNull;
    final timer = _latest(read);
    final people = family.hasError ? null : family.valueOrNull?.value;
    if (timer == null || people == null) {
      return FbPage(
        body: FbData<Object>(
          value: timer == null ? read : family,
          onRetry: timer == null
              ? ref.read(timerProvider(widget.id).notifier).refresh
              : ref.read(familyProvider.notifier).refresh,
          skeleton: const FbSkeletonRows(count: 4, avatar: false),
          builder: (_, _) => const SizedBox.shrink(),
        ),
      );
    }
    if (timer.memberId != people.myId) {
      return TheirPage(
        timer: timer,
        family: people,
        savedAt: (now?.isOffline ?? false) ? now!.at : null,
        onRefresh: ref.read(timerProvider(widget.id).notifier).refresh,
      );
    }
    if (_isStopped || timer.isOver) return StoppedPage(timer: timer);
    return MyTimer(
      timer: timer,
      family: people,
      onStopped: () => setState(() => _isStopped = true),
    );
  }

  /// What the server said last, wherever we have it from.
  SafetyTimer? _latest(AsyncValue<Cached<SafetyTimer>> read) {
    if (read.error case ApiError(isGone: true)) return null;
    return (read.hasError ? null : read.valueOrNull?.value) ??
        ref
            .watch(timersProvider)
            .valueOrNull
            ?.value
            .firstWhereOrNull((one) => one.id == widget.id);
  }
}
