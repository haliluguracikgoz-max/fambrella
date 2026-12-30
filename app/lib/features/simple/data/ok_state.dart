import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';

/// What has become of the last "İyiyim" of this phone.
enum OkState {
  /// It has arrived, or there was none.
  arrived,
  sending,

  /// Waits for the internet.
  waiting,

  /// The server did not want it.
  refused,
}

bool _isOk(OutboxItem item) => item.path.endsWith('/ok');

final okStateProvider = Provider.autoDispose<OkState>((ref) {
  final ok = ref.watch(outboxProvider).items.lastWhereOrNull(_isOk);
  if (ok == null) return OkState.arrived;
  if (!ok.isWaiting) return OkState.refused;
  final isOnline = ref.watch(networkProvider).valueOrNull ?? true;
  return isOnline && ok.attempts == 0 ? OkState.sending : OkState.waiting;
});

/// The id of one that has reached the family. That none waits any more does not mean that:
/// after a day it is not sent, see `CheckinActions`.
final okArrivedProvider = StreamProvider.autoDispose<String>(
  (ref) => ref
      .watch(outboxProvider.notifier)
      .results
      .where((result) => result.sent && _isOk(result.item))
      .map((result) => result.item.id),
);

/// "İyiyim", in place of one that was refused. Within a minute that one is sent again,
/// because a second one would count as said already.
Future<void> sayOk(WidgetRef ref) async {
  final outbox = ref.read(outboxProvider);
  final refused = [
    for (final item in outbox.items)
      if (_isOk(item) && !item.isWaiting) item,
  ];
  for (final item in refused) {
    final age = clock.now().difference(item.createdAt);
    if (age < const Duration(minutes: 1)) return outbox.retry(item.id);
    await outbox.discard(item.id);
  }
  try {
    await ref.read(checkinActionsProvider).sayOk();
  } on ApiError {
    // [okStateProvider] says it, and the tile shows it.
  }
}
