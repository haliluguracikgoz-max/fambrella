import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/domain/safety/timer.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Where "İyiyim" waits for the internet.
const timersQueue = 'timers';

/// Mine that is not over, and those of others of which I was told, in all my families and
/// also in one I was taken out of.
final personalTimersProvider = cachedRead<List<PersonalTimer>>(
  request: (_) => const ReadRequest('/me/timers'),
  decode: (json) => readList(json, PersonalTimer.fromJson),
  refreshOn: const {'timer.changed', 'sos.changed', 'family.changed'},
  unsent: Unsent(
    timersQueue,
    (timers, item) => [for (final one in timers) timerPersonWithOk(one, item)],
  ),
);

/// Who I am in the families in which a safety timer of mine runs. It ends when I leave
/// that family, and with my account, so the pages for that say so before.
final myTimersProvider = Provider.autoDispose<Set<String>>((ref) {
  final read = ref.watch(personalTimersProvider);
  return {
    if (!read.hasError)
      for (final one in read.valueOrNull?.value ?? const <PersonalTimer>[])
        if (one.isMine && !one.timer.isOver) one.around.myId,
  };
});

/// The timer as it stands once an "İyiyim" that still waits has arrived.
SafetyTimer timerWithOk(SafetyTimer timer, OutboxItem item) =>
    item.path.endsWith('/timers/${timer.id}/done') ? timer.withOk() : timer;

PersonalTimer timerPersonWithOk(PersonalTimer personal, OutboxItem item) =>
    personal.withTimer(timerWithOk(personal.timer, item));
