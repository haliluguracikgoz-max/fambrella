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
        item.body!.str('memberId'),
        item.body!.day('day'),
      ),
      _ => moods.withMood(Mood.fromJson(item.body!)),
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

/// `ref.read`, or the one of the app's container for what can still happen when the
/// widget is gone, like "Geri al" in a message.
typedef Read = T Function<T>(ProviderListenable<T> provider);

/// Saves my mood of today. It goes through the outbox, so it also works without
/// internet. `at` tells the server which of two phones was the last one.
Future<void> saveMood(Read read, int level, {String? note}) => _send(
  read,
  method: 'PUT',
  path: (_) => '/mood',
  more: {'level': level, 'note': note, 'at': timeToJson(clock.now())},
);

/// As if I had not said anything today.
Future<void> removeMood(Read read) =>
    _send(read, method: 'DELETE', path: (day) => '/moods/$day');

Future<void> _send(
  Read read, {
  required String method,
  required String Function(String day) path,
  Json more = const {},
}) async {
  final me = read(meProvider);
  if (me == null) return;
  final day = dayToJson(read(dayProvider));
  await read(outboxProvider).add(
    queue: _queue,
    method: method,
    path: '${read(familyPathProvider)}${path(day)}',
    // Whose and which day is for `unsent` above, the server knows it already.
    body: {'memberId': me.id, 'day': day, ...more},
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
