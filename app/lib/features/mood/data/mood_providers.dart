import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/mood/data/mood.dart';
import 'package:fambrella/modules/modules.dart';

const _queue = 'mood';

/// The last seven days of everybody, today included. What this phone could not send
/// yet is already in it.
final weekMoodsProvider = cachedRead<List<Mood>>(
  request: (ref) {
    final days = daysUntil(ref.watch(dayProvider), count: 7);
    return ReadRequest(
      '${ref.watch(familyPathProvider)}/moods',
      query: {'from': dayToJson(days.first), 'to': dayToJson(days.last)},
    );
  },
  decode: (json) => readList(json, Mood.fromJson),
  refreshOn: const {'mood.changed'},
  unsent: Unsent(
    _queue,
    (moods, item) => switch (item.method) {
      'DELETE' => moods.without(
        item.body!.str('_memberId'),
        item.body!.day('_day'),
      ),
      _ => moods.withMood(
        Mood.fromJson({...item.body!, 'memberId': item.body!['_memberId']}),
      ),
    },
  ),
);

final moodReminderProvider = cachedRead<MoodReminder>(
  request: (ref) =>
      ReadRequest('${ref.watch(familyPathProvider)}/mood-reminder'),
  decode: (json) => MoodReminder.fromJson(json! as Json),
);

/// My mood of today, or null as long as I have not said anything.
final myMoodProvider = Provider.autoDispose<Mood?>((ref) {
  final me = ref.watch(meProvider);
  final moods = ref.watch(weekMoodsProvider).valueOrNull?.value;
  return me == null ? null : moods?.of(me.id, ref.watch(dayProvider));
});

/// What the server refuses is not kept, and what stood there before stands there again.
/// If it was because the person has decided on another phone that moods may not be stored,
/// the next tap asks about that first.
final refusedMoodsProvider = StreamProvider<ApiError>((ref) {
  final outbox = ref.read(outboxProvider);
  return outbox.results
      .where((result) => !result.sent && result.item.queue == _queue)
      .map((result) {
        final error = result.error!;
        unawaited(outbox.discard(result.item.id));
        if (error.details['consent'] != null) {
          unawaited(quietly(ref.read(sessionProvider.notifier).reload));
        }
        return error;
      });
});

/// `ref.read`, or the one of the app's container for what can still happen when the
/// widget is gone, like "Geri al" in a message.
typedef Read = T Function<T>(ProviderListenable<T> provider);

/// Saves my mood of today. It goes through the outbox, so it also works without
/// internet. `at` tells the server which of two phones was the last one.
///
/// Only behind `answerMood` and `changeMood`, which ask first whether it may be stored.
Future<void> saveMood(Read read, int level, {String? note}) async {
  final me = read(meProvider);
  if (me == null) return;
  final day = dayToJson(read(dayProvider));
  await read(outboxProvider).add(
    queue: _queue,
    method: 'PUT',
    path: '${read(familyPathProvider)}/mood',
    // Whose it is the server knows already, `unsent` above does not.
    body: {
      '_memberId': me.id,
      'day': day,
      'level': level,
      'note': note,
      'at': timeToJson(clock.now()),
    },
    // The server takes no day that is further back.
    lasts: const Duration(days: 6),
  );
  // The daily question of this phone has its answer, also without internet.
  final question = 'mood:${me.id}:$day';
  await quietly(() => read(fbCoreProvider).reminderDone(question));
}

/// As if I had not said anything today.
Future<void> removeMood(Read read) async {
  final me = read(meProvider);
  if (me == null) return;
  final day = dayToJson(read(dayProvider));
  await read(outboxProvider).add(
    queue: _queue,
    method: 'DELETE',
    path: '${read(familyPathProvider)}/moods/$day',
    body: {'_memberId': me.id, '_day': day},
  );
}

/// The server answers at once here, so the switch waits for it and goes back when the
/// change did not work.
Future<void> saveMoodReminder(WidgetRef ref, MoodReminder reminder) => ref
    .read(moodReminderProvider.notifier)
    .change(
      (_) => reminder,
      () => ref
          .read(apiProvider)
          .put(
            '${ref.read(familyPathProvider)}/mood-reminder',
            reminder.toJson(),
          ),
    );
