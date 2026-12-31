import 'dart:async';

import 'package:fambrella/features/sos/data/own_news.dart';
import 'package:fambrella/features/sos/data/own_sos.dart';
import 'package:fambrella/features/sos/ui/rest_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The same press and the same answers as in earnest, only that nobody hears of it. It
/// opens only for whoever asks for it, and its button is empty instead of red, so that
/// nobody takes one for the other.
class PracticePage extends ConsumerStatefulWidget {
  const PracticePage({super.key});

  @override
  ConsumerState<PracticePage> createState() => _PracticePageState();
}

class _PracticePageState extends ConsumerState<PracticePage> {
  static const _tick = Duration(milliseconds: 200);

  Timer? _timer;

  /// Null before the button was held.
  Duration? _passed;

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _start(_Rehearsal rehearsal) {
    ref.read(hasTriedSosProvider.notifier).done();
    setState(() => _passed = Duration.zero);
    _timer = Timer.periodic(_tick, (timer) {
      setState(() => _passed = _passed! + _tick);
      if (rehearsal.isOver(_passed!)) timer.cancel();
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final rehearsal = _Rehearsal(family?.others ?? const []);
    final passed = _passed;
    if (passed == null) return _before(context, rehearsal);

    final format = context.format;
    final news = OwnNews.of(
      rehearsal.at(passed),
      now: format.now,
      passed: passed,
      family: family,
    );
    final isOver = rehearsal.isOver(passed);
    return RoundStage(
      hasBar: true,
      title: isOver ? l10n.sosTryDone : news.title(format),
      line: isOver ? l10n.sosTryNobody : l10n.sosTryBody,
      note: isOver ? l10n.sosTryNear : null,
      people: [
        for (final one in news.family)
          FbShelterPerson(
            id: one.id,
            name: one.name,
            colorIndex: one.colorIndex,
            photoUrl: one.photoUrl,
            state: one.state,
          ),
      ],
      disc: RunningDisc(since: passed, label: l10n.sosTryRunning),
      buttons: [
        if (isOver) FbButton(l10n.coreDone, onPressed: () => fbGoBack(context)),
        FbButton.destructive(
          l10n.sosTryReal,
          outlined: true,
          expand: true,
          onPressed: () => context.go(Links.emergency),
        ),
      ],
    );
  }

  Widget _before(BuildContext context, _Rehearsal rehearsal) {
    final c = context.colors;
    final l10n = context.l10n;
    return RoundStage(
      title: l10n.sosTryRunning,
      line: l10n.sosTryQuiet,
      note: l10n.sosTryHold,
      onBack: () => fbGoBack(context),
      people: [
        for (final member in rehearsal.family)
          FbShelterPerson(
            id: member.id,
            name: member.name,
            colorIndex: member.colorIndex,
            photoUrl: member.photoUrl,
          ),
      ],
      disc: FbHoldButton(
        label: l10n.sosTryMenu,
        size: FbShelter.size,
        // Given, so that a screen reader does not ask as before a real one.
        color: c.sos,
        onHeld: () => _start(rehearsal),
        // Empty: here it does nothing real.
        child: Container(
          width: FbShelter.size,
          height: FbShelter.size,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: c.card,
            border: Border.all(color: c.line, width: 2),
          ),
          child: SosWord(color: c.sosText),
        ),
      ),
    );
  }
}

/// What the family would do, shortened to a few seconds: every phone rings, two people
/// look, one comes.
class _Rehearsal {
  const _Rehearsal(this.family);

  final List<Member> family;

  static const _first = Duration(milliseconds: 1200);
  static const _next = Duration(milliseconds: 400);
  static const _pause = Duration(milliseconds: 1600);

  Duration get _allReached => _first + _next * family.length;

  bool isOver(Duration passed) =>
      passed >= _allReached + _pause * (family.isEmpty ? 1 : 4);

  SosProgress at(Duration passed) {
    final ids = [for (final member in family) member.id];
    final reached = [
      for (final (i, id) in ids.indexed)
        if (passed >= _first + _next * i) id,
    ];
    final sinceAll = passed - _allReached;
    return SosProgress(
      id: 'practice',
      kind: SosKind.sos,
      stage: SosStage.sent,
      reached: reached,
      seen: [
        if (sinceAll >= _pause) ...ids.take(1),
        if (sinceAll >= _pause * 2) ...ids.skip(1).take(1),
      ],
      coming: [if (sinceAll >= _pause * 3) ...ids.take(1)],
    );
  }
}
