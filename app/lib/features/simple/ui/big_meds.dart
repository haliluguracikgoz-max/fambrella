import 'dart:async';

import 'package:fambrella/domain/meds/meds.dart';
import 'package:fambrella/features/simple/data/big_sounds.dart';
import 'package:fambrella/features/simple/ui/big_notice.dart';
import 'package:fambrella/features/simple/ui/big_page.dart';
import 'package:fambrella/features/simple/ui/big_scroll.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "İlaçlarım": one question for what waits, and what there is to take today when
/// nothing does.
class BigMeds extends ConsumerStatefulWidget {
  const BigMeds({super.key});

  @override
  ConsumerState<BigMeds> createState() => _BigMedsState();
}

/// What the last tap has done, and how it is undone.
typedef _Done = ({
  Widget above,
  String title,
  String? line,
  VoidCallback undo,
  bool leaves,
});

class _BigMedsState extends ConsumerState<BigMeds> {
  /// The phone may lie on the table until the next dose, and then it has to ask again.
  static const _remembered = Duration(minutes: 1);

  _Done? _done;

  /// Why an answer does not count.
  NotCounted? _problem;
  Timer? _over;

  @override
  void dispose() {
    _over?.cancel();
    super.dispose();
  }

  void _show(_Done done, BigSound sound) {
    unawaited(ref.read(bigSoundProvider)(sound));
    setState(() => _done = done);
    _over?.cancel();
    _over = Timer(_remembered, _goOn);
  }

  /// To the next question, or to the day.
  void _goOn() {
    _over?.cancel();
    setState(() {
      _done = null;
      _problem = null;
    });
  }

  void _answer(DoseSlot slot, DoseAnswer answer) {
    final l10n = context.l10n;
    final answers = ref.read(doseAnswersProvider);
    final doses = slot.open;
    unawaited(answers.give(slot, answer, only: doses));
    final isTaken = answer == DoseAnswer.taken;
    _show((
      above: isTaken ? const BigTick() : const BigNoted(FbIcons.minus),
      title: isTaken ? l10n.simpleMedWasTaken : l10n.simpleMedWasNotTaken,
      line: context.format.names([for (final dose in doses) dose.name], max: 9),
      undo: () => unawaited(answers.give(slot, DoseAnswer.due, only: doses)),
      leaves: false,
    ), isTaken ? BigSound.done : BigSound.noted);
  }

  void _putOff(DoseSlot slot) {
    unawaited(quietly(() => ref.read(doseAnswersProvider).putOff(slot)));
    _show((
      above: const BigNoted(FbIcons.clock),
      title: context.l10n.simpleMedWasPutOff(n: DoseAnswers.putOffMinutes),
      line: null,
      undo: () {},
      // The dose still waits, and it was just said that we do not ask now.
      leaves: true,
    ), BigSound.noted);
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(notCountedProvider, (_, news) {
      final why = news.valueOrNull;
      if (why != null) setState(() => _problem = why);
    });
    final l10n = context.l10n;
    if (_problem case final problem?) {
      return BigNotice(
        title: problem.isAlready
            ? l10n.medsAlreadyMarked
            : l10n.simpleMedRefused,
        line: problem.text(l10n),
        actions: [FbButton(l10n.simpleFine, tall: true, onPressed: _goOn)],
      );
    }
    final value = ref.watch(familyMedsProvider);
    return FbLiveBuilder(
      builder: (context) {
        final all = value.valueOrNull?.value;
        final meds = all?.mine;
        if (_done case final done?) return _confirmation(done, meds);
        if (all == null || meds == null) {
          return BigPage(
            title: l10n.simpleMeds,
            child: FbData(
              value: value,
              onRetry: () => unawaited(refreshMeds(ref)),
              skeleton: const FbSkeletonRows(count: 3, avatar: false),
              builder: (_, _) => const SizedBox.shrink(),
            ),
          );
        }
        final slot = meds.due ?? meds.missed;
        if (slot != null) return _question(slot, meds);
        return _Day(
          meds,
          hearers: Hearers(all.family, all.family.me),
          onTaken: (slot) => _answer(slot, DoseAnswer.taken),
        );
      },
    );
  }

  Widget _confirmation(_Done done, PersonMeds? meds) {
    final l10n = context.l10n;
    final isMore = meds != null && meds.waiting.isNotEmpty;
    return BigNotice(
      above: done.above,
      title: done.title,
      line: done.line,
      actions: [
        FbButton(
          l10n.simpleFine,
          tall: true,
          onPressed: () => done.leaves || !isMore ? fbGoBack(context) : _goOn(),
        ),
        FbButton.outline(
          l10n.simpleMistake,
          tall: true,
          onPressed: () {
            done.undo();
            _goOn();
          },
        ),
      ],
    );
  }

  Widget _question(DoseSlot slot, PersonMeds meds) {
    final l10n = context.l10n;
    final words = MedsWords.of(context);
    final doses = slot.open;
    return BigPage(
      key: ValueKey(slot.dueAt),
      title: l10n.simpleMedAsk(count: doses.length),
      actions: [
        FbButton(
          l10n.simpleMedTook,
          tall: true,
          onPressed: () => _answer(slot, DoseAnswer.taken),
        ),
        if (slot.isDue)
          FbButton.outline(
            l10n.simpleMedLater(n: DoseAnswers.putOffMinutes),
            tall: true,
            onPressed: () => _putOff(slot),
          )
        else
          FbButton.outline(
            l10n.simpleMedNot,
            tall: true,
            onPressed: () => _answer(slot, DoseAnswer.skipped),
          ),
      ],
      child: BigScroll(
        child: _Doses(
          time: words.sentence(words.when(slot.onTheirClock, meds.today)),
          doses: doses,
        ),
      ),
    );
  }
}

/// What is taken at one time, each medicine with its amount.
class _Doses extends StatelessWidget {
  const _Doses({
    required this.time,
    required this.doses,
    this.state,
    this.action,
  });

  final String time;
  final List<Dose> doses;

  /// How it went, at the end of the first line.
  final Widget? state;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final words = MedsWords.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: FbRadius.cardAll,
        border: Border.all(color: c.line),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: FbSpace.item,
          children: [
            MergeSemantics(
              child: OverflowBar(
                alignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(time, style: t.heading.tabular.tinted(c.inkSoft)),
                  ?state,
                ],
              ),
            ),
            for (final dose in doses)
              MergeSemantics(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    FbWholeWords(
                      child: Text(words.own(dose.name), style: t.title),
                    ),
                    FbWholeWords(
                      child: Text(
                        words.amount(dose.amount, dose.note),
                        style: t.heading.copyWith(fontWeight: FontWeight.w400),
                      ),
                    ),
                  ],
                ),
              ),
            ?action,
          ],
        ),
      ),
    );
  }
}

/// What there is to take today, in the order of the day.
class _Day extends StatelessWidget {
  const _Day(this.meds, {required this.hearers, required this.onTaken});

  final PersonMeds meds;
  final Hearers hearers;
  final void Function(DoseSlot slot) onTaken;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final t = context.type;
    final c = context.colors;
    final words = MedsWords.of(context);
    final slots = meds.todaysSlots;
    final next = slots
        .where((slot) => slot.doses.any((dose) => dose.id == meds.next?.id))
        .firstOrNull;
    return BigPage(
      title: meds.meds.isEmpty && slots.isEmpty
          ? l10n.simpleMedNone
          : words.mine(meds),
      child: BigScroll(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (meds.meds.isNotEmpty && hearers.isNobody) _NobodyHears(hearers),
            for (final slot in slots)
              Padding(
                padding: const EdgeInsets.only(bottom: FbSpace.item),
                child: _Doses(
                  time: words.sentence(
                    words.when(slot.onTheirClock, meds.today),
                  ),
                  doses: slot.doses,
                  state: _State(slot),
                  // Taken a little early, before the phone has asked.
                  action:
                      slot == next && slot.open.first.canBeAnswered(meds.now)
                      ? FbButton.outline(
                          l10n.simpleMedEarly,
                          tall: true,
                          onPressed: () => onTaken(slot),
                        )
                      : null,
                ),
              ),
            Padding(
              padding: const EdgeInsets.only(top: FbSpace.item),
              child: Text(
                l10n.healthDisclaimer,
                style: t.body.tinted(c.inkSoft),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Nobody hears any more when a dose is missed. Whoever lives alone relies on it.
class _NobodyHears extends StatelessWidget {
  const _NobodyHears(this.hearers);

  final Hearers hearers;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final t = context.type;
    final c = context.colors;
    final off = hearers.missing;
    return MergeSemantics(
      child: Padding(
        padding: const EdgeInsets.only(bottom: 20),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: FbSpace.item,
          children: [
            Icon(FbIcons.warningCircle, size: 28, color: c.warn),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 4,
                children: [
                  FbWholeWords(
                    child: Text(
                      MedsWords.of(context).hearers(hearers),
                      style: t.heading,
                    ),
                  ),
                  Text(
                    l10n.safetyAllOff(
                      n: off.length,
                      names: context.format.names([
                        for (final person in off) person.name,
                      ]),
                    ),
                    style: t.body.tinted(c.inkSoft),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// "Alındı" with a tick. Nothing where the time has not come.
class _State extends StatelessWidget {
  const _State(this.slot);

  final DoseSlot slot;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final dose = slot.open.firstOrNull ?? slot.doses.first;
    if (dose.state == DoseState.upcoming) return const SizedBox.shrink();
    final color = dose.isTaken
        ? c.ink
        : dose.isMissed
        ? c.warn
        : c.inkSoft;
    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: 6,
      children: [
        if (dose.isTaken) Icon(FbIcons.check, size: 24, color: color),
        Flexible(
          child: Text(
            MedsWords.of(context).state(dose),
            style: context.type.heading.tinted(color),
          ),
        ),
      ],
    );
  }
}
