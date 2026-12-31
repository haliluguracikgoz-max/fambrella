import 'package:collection/collection.dart';
import 'package:fambrella/features/timers/data/timers.dart';
import 'package:fambrella/features/timers/ui/my_timer.dart';
import 'package:fambrella/features/timers/ui/told_page.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One timer, where a notification leads: mine, or that of somebody who chose me. Also
/// when it runs in another family than the one on screen, or in one that is over for me.
class TimerScreen extends ConsumerWidget {
  const TimerScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(activeFamilyProvider) == null) return _ByPerson(id);
    final read = ref.watch(timerProvider(id));
    if (read.error case ApiError(isGone: true)) return _ByPerson(id);
    final family = ref.watch(familyProvider);
    final now = read.hasError ? null : read.valueOrNull;
    final timer = now?.value ?? _known(ref);
    final people = family.hasError ? null : family.valueOrNull?.value;
    if (timer == null || people == null) {
      return _Waiting(
        timer == null ? read : family,
        onRetry: timer == null
            ? ref.read(timerProvider(id).notifier).refresh
            : ref.read(familyProvider.notifier).refresh,
      );
    }
    return _Page(
      timer: timer,
      family: people,
      savedAt: (now?.isOffline ?? false) ? now!.at : null,
      onRefresh: ref.read(timerProvider(id).notifier).refresh,
    );
  }

  /// What the server said last in the list.
  SafetyTimer? _known(WidgetRef ref) => ref
      .watch(timersProvider)
      .valueOrNull
      ?.value
      .firstWhereOrNull((one) => one.id == id);
}

class _ByPerson extends ConsumerWidget {
  const _ByPerson(this.id);

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final read = ref.watch(personalTimerProvider(id));
    final onRefresh = ref.read(personalTimerProvider(id).notifier).refresh;
    final now = read.hasError ? null : read.valueOrNull;
    if (now == null) return _Waiting(read, onRetry: onRefresh);
    final PersonalTimer(:timer, :around, :point, :place) = now.value;
    return _Page(
      timer: timer,
      family: around,
      seen: SeenAt(point: point, place: place),
      savedAt: now.isOffline ? now.at : null,
      onRefresh: onRefresh,
    );
  }
}

class _Waiting extends StatelessWidget {
  const _Waiting(this.value, {required this.onRetry});

  final AsyncValue<Cached<Object>> value;
  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) => FbPage(
    body: FbData<Object>(
      value: value,
      onRetry: onRetry,
      skeleton: const FbSkeletonRows(count: 4, avatar: false),
      builder: (_, _) => const SizedBox.shrink(),
    ),
  );
}

class _Page extends StatefulWidget {
  const _Page({
    required this.timer,
    required this.family,
    required this.savedAt,
    required this.onRefresh,
    this.seen,
  });

  final SafetyTimer timer;
  final FamilyState family;
  final DateTime? savedAt;
  final Future<void> Function() onRefresh;
  final SeenAt? seen;

  @override
  State<_Page> createState() => _PageState();
}

class _PageState extends State<_Page> {
  bool _isStopped = false;

  @override
  Widget build(BuildContext context) {
    final timer = widget.timer;
    if (timer.memberId != widget.family.myId) {
      return TheirPage(
        timer: timer,
        family: widget.family,
        seen: widget.seen,
        savedAt: widget.savedAt,
        onRefresh: widget.onRefresh,
      );
    }
    if (_isStopped || timer.isOver) return StoppedPage(timer: timer);
    return MyTimer(
      timer: timer,
      family: widget.family,
      onStopped: () => setState(() => _isStopped = true),
    );
  }
}
