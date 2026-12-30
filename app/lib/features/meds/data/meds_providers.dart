import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/meds/data/dose.dart';
import 'package:fambrella/features/meds/data/med.dart';
import 'package:fambrella/features/meds/data/person_meds.dart';
import 'package:fambrella/modules/modules.dart';

const _queue = 'doses';

/// The medicines of everybody whose medicines this phone may see, its own included.
final medsProvider = cachedRead<List<Med>>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/meds'),
  decode: (json) => readList(json, Med.fromJson),
  refreshOn: const {'med.changed'},
);

/// Their doses of the last seven days and the next seven. The request names no days, so
/// that the answer of yesterday is still a good one after a night without internet.
/// What this phone could not send yet is already in it.
final dosesProvider = cachedRead<List<Dose>>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/doses'),
  decode: (json) => readList(json, Dose.fromJson),
  refreshOn: const {'med.changed'},
  unsent: const Unsent(_queue, _withAnswer),
);

/// The seven days that end with `last`, further back than [dosesProvider] reaches.
final weekDosesProvider = cachedReadBy<List<Dose>, ({String of, DateTime last})>(
  request: (ref, week) => ReadRequest(
    '${ref.watch(familyPathProvider)}/doses',
    query: {
      'memberId': week.of,
      'from': dayToJson(daysUntil(week.last, count: 7).first),
      'to': dayToJson(week.last),
    },
  ),
  decode: (json) => readList(json, Dose.fromJson),
  refreshOn: const {'med.changed'},
  unsent: (_) => const Unsent(_queue, _withAnswer),
);

List<Dose> _withAnswer(List<Dose> doses, OutboxItem item) => [
  for (final dose in doses)
    item.path.endsWith('/${dose.id}') ? dose.withAnswer(item.body!) : dose,
];

/// Medicines and doses together, because no page needs one without the other.
class FamilyMeds {
  const FamilyMeds(this._meds, this._doses);

  final List<Med> _meds;
  final List<Dose> _doses;

  /// A new one at every look, because time goes on.
  PersonMeds of(String memberId) => PersonMeds(
    memberId: memberId,
    meds: _meds,
    doses: _doses,
    now: clock.now(),
  );

  Med? med(String id) {
    for (final med in _meds) {
      if (med.id == id) return med;
    }
    return null;
  }
}

final familyMedsProvider = Provider.autoDispose<AsyncValue<Cached<FamilyMeds>>>((
  ref,
) {
  final meds = ref.watch(medsProvider);
  final doses = ref.watch(dosesProvider);
  for (final read in [meds, doses]) {
    if (read.hasError && !read.isLoading) {
      return AsyncError(read.error!, read.stackTrace!);
    }
  }
  final (a, b) = (meds.valueOrNull, doses.valueOrNull);
  if (a == null || b == null) return const AsyncLoading();
  return AsyncData(
    Cached(
      FamilyMeds(a.value, b.value),
      at: a.at.isBefore(b.at) ? a.at : b.at,
      problem: a.problem ?? b.problem,
    ),
  );
});

Future<void> refreshMeds(WidgetRef ref) => Future.wait([
  ref.read(medsProvider.notifier).refresh(),
  ref.read(dosesProvider.notifier).refresh(),
]);

enum DoseAnswer { taken, skipped, due }

/// Lives as long as the app, so that an answer can still be taken back when its page is
/// closed.
final doseAnswersProvider = Provider<DoseAnswers>((ref) {
  final answers = DoseAnswers(ref);
  ref.onDispose(answers.dispose);
  return answers;
});

/// "Aldım", "Atla" and taking it back. Answers go through the outbox: they count
/// without internet too, with the time at which they were given.
class DoseAnswers {
  DoseAnswers(this._ref) {
    final outbox = _ref.read(outboxProvider);
    _results = outbox.results.listen((result) {
      final error = result.error;
      if (result.item.queue != _queue || error == null) return;
      // It will not count later either, so it does not have to wait there.
      unawaited(outbox.discard(result.item.id));
      _refused.add(error);
    });
  }

  final Ref _ref;
  late final StreamSubscription<void> _results;
  final _refused = StreamController<ApiError>.broadcast();

  /// The server did not take an answer, for example because it came after a week.
  Stream<ApiError> get refused => _refused.stream;

  /// Answers what is still open of [slot], or [only] some of it.
  Future<void> give(
    DoseSlot slot,
    DoseAnswer answer, {
    List<Dose>? only,
    DateTime? at,
  }) async {
    final doses = only ?? slot.open;
    final path = _ref.read(familyPathProvider);
    final body = {
      'state': answer.name,
      'at': timeToJson(at ?? clock.now()),
    };
    for (final dose in doses) {
      await _ref
          .read(outboxProvider)
          .add(
            queue: _queue,
            method: 'POST',
            path: '$path/doses/${dose.id}',
            body: body,
          );
    }
    final rest = slot.open.where((dose) => !doses.contains(dose));
    if (answer == DoseAnswer.due || rest.isNotEmpty) return;
    // Without internet no new plan can come, and the phone would go on ringing. Whoever
    // answers for somebody else has no such reminder, and then nothing happens.
    await quietly(
      () => _ref.read(fbCoreProvider).reminderDone(slot.reminderId),
    );
  }

  /// The phone reminds again in ten minutes. Nobody else hears of it.
  Future<void> putOff(DoseSlot slot) =>
      _ref.read(fbCoreProvider).snoozeReminder(slot.reminderId);

  void dispose() {
    unawaited(_results.cancel());
    unawaited(_refused.close());
  }
}
