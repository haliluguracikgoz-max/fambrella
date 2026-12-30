import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/features/siren/data/siren.dart';
import 'package:fambrella/modules/modules.dart';

final sirensProvider = cachedRead<SirenList>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/sirens'),
  decode: SirenList.fromJson,
  refreshOn: const {'siren.changed'},
);

/// What this person has sounded within the last day, the newest first, also on another
/// device. The siren that was pressed here counts before the server has answered.
final ownSirensProvider = Provider.autoDispose<List<Siren>>((ref) {
  final me = ref.watch(familyNowProvider)?.myId;
  final list = ref.watch(sirensProvider).valueOrNull?.value;
  final known = [...?list?.items.where((siren) => siren.fromId == me)];
  final pressed = ref.watch(sirenPressProvider);
  if (pressed == null) return known;
  if (known.byId(pressed.id) == null) return [pressed, ...known];
  return [
    for (final siren in known)
      siren.id == pressed.id ? siren.begunAt(pressed.at) : siren,
  ];
});

/// The siren that was sounded on this phone, for as long as it rings.
final ringingHereProvider = Provider.autoDispose<Siren?>((ref) {
  final pressed = ref.watch(sirenPressProvider);
  if (pressed == null) return null;
  final siren = ref.watch(ownSirensProvider).byId(pressed.id);
  final now = clock.now();
  if (siren == null || !siren.isRunning(now)) return null;
  // Nobody says so when the last round is over.
  final rest = siren.at.add(Siren.lasts).difference(now);
  final soon = Timer(
    rest > Duration.zero ? rest : const Duration(seconds: 1),
    ref.invalidateSelf,
  );
  ref.onDispose(soon.cancel);
  return siren;
});

/// The siren that was pressed on this phone last. Null after it was stopped, and when it
/// did not get through.
final sirenPressProvider = NotifierProvider<SirenPress, Siren?>(SirenPress.new);

class SirenPress extends Notifier<Siren?> {
  /// Done when the server has said something to the last press.
  Future<void> _asked = Future.value();

  @override
  Siren? build() {
    // Of another family, or of another person: not here.
    ref.watch(activeFamilyProvider);
    return null;
  }

  String get _path => '${ref.read(familyPathProvider)}/sirens';

  /// Now or not at all. The same [id] rings only once, so pressing again is safe when no
  /// answer came back.
  Future<void> ring(
    String id, {
    required String fromId,
    required Set<String> to,
    required String? message,
  }) async {
    final at = clock.now();
    final pressed = state = Siren(
      id: id,
      fromId: fromId,
      message: message,
      at: at,
      targets: [
        for (final memberId in to)
          SirenTarget(memberId: memberId, state: SirenState.sent, at: at),
      ],
    );
    final answer = ref
        .read(apiProvider)
        .sendNow(
          'POST',
          _path,
          body: {
            'id': id,
            'memberIds': [...to],
            'message': message,
          },
        );
    _asked = answer.then((_) {}, onError: (_) {});
    try {
      final siren = Siren.fromJson((await answer)! as Json);
      if (identical(state, pressed)) state = siren.begunAt(at);
    } on Object {
      if (identical(state, pressed)) state = null;
      rethrow;
    } finally {
      // When only the answer was lost, the list knows that it rings.
      if (ref.exists(sirensProvider)) {
        unawaited(ref.read(sirensProvider.notifier).refresh());
      }
    }
  }

  /// Throws when the other phones hear of it only later. Then at least the next round
  /// stays away.
  Future<void> stop(String id) async {
    if (state?.id == id) state = null;
    await _asked;
    final path = '$_path/$id/stop';
    ApiError? problem;
    await ref.read(sirensProvider.notifier).change(
      (list) => list.stopped(id, clock.now()),
      () async {
        try {
          await ref.read(apiProvider).sendNow('POST', path, body: const {});
        } on ApiError catch (e) {
          // Otherwise there is nothing to stop any more.
          if (!e.isTemporary) return;
          problem = e;
          await ref
              .read(outboxProvider)
              .add(queue: 'siren', method: 'POST', path: path, body: const {});
        }
      },
    );
    if (problem case final problem?) throw problem;
  }
}

extension NewestSiren on List<Siren> {
  Siren? byId(String id) => firstWhereOrNull((siren) => siren.id == id);

  /// The newest that rings, for [memberId] when given.
  Siren? running(DateTime now, {String? memberId}) => firstWhereOrNull(
    (siren) =>
        siren.isRunning(now) &&
        (memberId == null ||
            siren.targets.any((target) => target.memberId == memberId)),
  );
}
