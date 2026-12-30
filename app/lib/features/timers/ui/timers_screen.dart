import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/timers/data/timer.dart';
import 'package:fambrella/features/timers/data/timers.dart';
import 'package:fambrella/features/timers/ui/my_timer.dart';
import 'package:fambrella/features/timers/ui/start_page.dart';
import 'package:fambrella/features/timers/ui/told_page.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Sayaç": mine while it runs, otherwise the page that starts one. The one becomes the
/// other in its place.
class TimersScreen extends ConsumerStatefulWidget {
  const TimersScreen({super.key});

  @override
  ConsumerState<TimersScreen> createState() => _TimersScreenState();
}

class _TimersScreenState extends ConsumerState<TimersScreen> {
  /// What the server answered to "Başlat", until the list has it.
  SafetyTimer? _started;
  DateTime? _startedAt;

  /// The one that ran on this page.
  SafetyTimer? _last;
  bool _isStopped = false;

  @override
  Widget build(BuildContext context) {
    final read = ref.watch(timersProvider);
    final family = ref.watch(familyProvider);
    final cached = read.hasError ? null : read.valueOrNull;
    final people = family.hasError ? null : family.valueOrNull?.value;
    if (cached == null || people == null) {
      return FbPage(
        body: FbData<Object>(
          value: people == null ? family : read,
          onRetry: people == null
              ? ref.read(familyProvider.notifier).refresh
              : ref.read(timersProvider.notifier).refresh,
          skeleton: const FbSkeletonRows(count: 4, avatar: false),
          builder: (_, _) => const SizedBox.shrink(),
        ),
      );
    }
    final isNews = _startedAt == null || cached.at.isAfter(_startedAt!);
    final mine = cached.value.of(people.myId) ?? (isNews ? null : _started);
    if (mine != null && !_isStopped) {
      _last = mine;
      return MyTimer(
        timer: mine,
        family: people,
        onStopped: () => setState(() => _isStopped = true),
      );
    }
    if (_last case final last?) return StoppedPage(timer: last);
    if (people.others.every((member) => !member.isActive)) {
      return const _Nobody();
    }
    return StartPage(
      family: people,
      onStarted: (timer) => setState(() {
        _started = timer;
        _startedAt = clock.now();
      }),
    );
  }
}

class _Nobody extends StatelessWidget {
  const _Nobody();

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbPage(
      bottom: FbButton(
        l10n.timersInvite,
        onPressed: () => unawaited(context.push(Links.inviteSomebody)),
      ),
      body: FbMessage(
        picture: 'invite',
        title: l10n.timersNobody,
        body: l10n.timersNobodyMeans,
      ),
    );
  }
}
