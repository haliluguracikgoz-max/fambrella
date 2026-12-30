import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/domain/meds/dose.dart';
import 'package:fambrella/domain/meds/med.dart';
import 'package:fambrella/domain/meds/person_meds.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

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
final weekDosesProvider =
    cachedReadBy<List<Dose>, ({String of, DateTime last})>(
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

/// People, medicines and doses together, because no page needs one without the others.
class FamilyMeds {
  const FamilyMeds(this.family, this._meds, this._doses);

  final FamilyState family;
  final List<Med> _meds;
  final List<Dose> _doses;

  /// A new one at every look, because time goes on.
  PersonMeds of(String memberId) => PersonMeds(
    memberId: memberId,
    meds: _meds,
    doses: _doses,
    now: clock.now(),
    isOff: family.member(memberId)?.hearsNothing ?? false,
  );

  PersonMeds get mine => of(family.myId);

  Med? med(String id) => _meds.firstWhereOrNull((med) => med.id == id);

  /// Whose medicine it is, also when it was deleted and only its doses are left.
  String? ownerOf(String medId) =>
      med(medId)?.memberId ??
      _doses.firstWhereOrNull((dose) => dose.medId == medId)?.memberId;

  /// Before this day there is nothing to look at. Null when there is nothing at all.
  DateTime? firstDayOf(String memberId) => [
    for (final med in _meds)
      if (med.memberId == memberId) med.startDate,
    for (final dose in _doses)
      if (dose.memberId == memberId) dose.day,
  ].minOrNull;

  /// Everybody else whose medicines concern the person who uses this phone.
  List<PersonMeds> get others => [
    for (final member in family.others)
      if (family.canSee(member, Private.meds))
        if (of(member.id) case final meds
            when meds.meds.isNotEmpty || _caresFor(member))
          meds,
  ];

  bool _caresFor(Member member) =>
      family.me.role == Role.caregiver && member.role == Role.elder;
}

final familyMedsProvider = Provider.autoDispose<AsyncValue<Cached<FamilyMeds>>>(
  (ref) {
    final family = ref.watch(familyProvider);
    final meds = ref.watch(medsProvider);
    final doses = ref.watch(dosesProvider);
    for (final AsyncValue<Object> read in [family, meds, doses]) {
      if (read.hasError && !read.isLoading) {
        return AsyncError(read.error!, read.stackTrace!);
      }
    }
    final people = family.valueOrNull?.value;
    final (a, b) = (meds.valueOrNull, doses.valueOrNull);
    if (people == null || a == null || b == null) return const AsyncLoading();
    return AsyncData(
      Cached(
        FamilyMeds(people, a.value, b.value),
        at: a.at.isBefore(b.at) ? a.at : b.at,
        problem: a.problem ?? b.problem,
      ),
    );
  },
);

Future<void> refreshMeds(WidgetRef ref) => Future.wait([
  ref.read(familyProvider.notifier).refresh(),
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

/// The server did not take an answer. The page that is open says so.
final refusedAnswersProvider = StreamProvider.autoDispose<ApiError>(
  (ref) => ref.watch(doseAnswersProvider).refused,
);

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

  static const putOffMinutes = 10;

  /// The server takes an answer until eight days after the dose.
  static const _lasts = Duration(days: 7);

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
    final body = {'state': answer.name, 'at': timeToJson(at ?? clock.now())};
    for (final dose in doses) {
      await _ref
          .read(outboxProvider)
          .add(
            queue: _queue,
            method: 'POST',
            path: '$path/doses/${dose.id}',
            body: body,
            lasts: _lasts,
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

  /// Puts right what stands there, also an answer that somebody gave before. Of two
  /// answers the server keeps the one that is more likely true, so the old one is taken
  /// back first.
  Future<void> correct(Dose dose, DoseAnswer answer, {DateTime? at}) async {
    final slot = DoseSlot([dose]);
    if (dose.isAnswered) await give(slot, DoseAnswer.due, only: [dose]);
    if (answer != DoseAnswer.due) {
      await give(slot, answer, only: [dose], at: at);
    }
  }

  /// The phone reminds again after [putOffMinutes]. Nobody else hears of it.
  Future<void> putOff(DoseSlot slot) => _ref
      .read(fbCoreProvider)
      .snoozeReminder(slot.reminderId, minutes: putOffMinutes);

  void dispose() {
    unawaited(_results.cancel());
    unawaited(_refused.close());
  }
}
