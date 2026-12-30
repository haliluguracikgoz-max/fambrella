import 'dart:async';

import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/features/trips/data/trip_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Title and line of a trip, with the margin of the page.
class TripHead extends StatelessWidget {
  const TripHead(this.words, {this.end = FbSpace.margin, super.key});

  final TripWords words;

  /// Left free at the end of the title.
  final double end;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      Padding(
        padding: EdgeInsetsDirectional.only(
          start: FbSpace.margin,
          top: 4,
          end: end,
        ),
        child: FbTitle(words.title),
      ),
      if (words.line case final line?)
        Padding(
          padding: FbSpace.page.copyWith(top: 4),
          child: FbWholeWords(
            child: Text(
              line,
              style: context.type.body.tabular.tinted(context.colors.inkSoft),
            ),
          ),
        ),
    ],
  );
}

/// My own trip: how long it still takes, who sees me, and the way to end it. On its page
/// and, while it runs, on my own sheet at home.
class MyTripCard extends ConsumerStatefulWidget {
  const MyTripCard(this.trip, {this.end = FbSpace.margin, super.key});

  final Trip trip;

  /// Left free at the end of the first line.
  final double end;

  @override
  ConsumerState<MyTripCard> createState() => _MyTripCardState();
}

class _MyTripCardState extends ConsumerState<MyTripCard> with FbSending {
  Future<void> _end() async {
    final id = widget.trip.id;
    final path = '${ref.read(familyPathProvider)}/trips/$id/end';
    await send(() async {
      await ref.read(apiProvider).sendNow('POST', path);
      // The live connection says it as well, but it may be late.
      if (!mounted) return;
      unawaited(ref.read(runningTripsProvider.notifier).refresh());
      await ref.read(tripProvider(id).notifier).refresh();
    });
  }

  @override
  Widget build(BuildContext context) {
    final trip = widget.trip;
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final followers = [for (final id in trip.followerIds) ?family?.member(id)];
    final checkinId = trip.checkinId;
    final question = checkinId == null
        ? null
        : ref.watch(checkinProvider(checkinId)).valueOrNull?.value;
    return FbLiveBuilder(
      builder: (context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (trip.isRunning && (question?.isOpen ?? false))
            AreYouOk(trip: trip, question: question!, end: widget.end)
          else
            TripHead(context.format.myTrip(trip, followers), end: widget.end),
          if (trip.isRunning) ...[
            if (followers.isNotEmpty) ...[
              const SizedBox(height: FbSpace.margin),
              _SeenBy(followers),
            ],
            const SizedBox(height: FbSpace.x6),
            Padding(
              padding: FbSpace.page,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: FbSpace.x2,
                children: [
                  if (problem case final problem?) FbProblem(problem),
                  FbButton.outline(
                    l10n.tripsEnd,
                    busy: isSending,
                    onPressed: () => unawaited(_end()),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// "Nermin ve Mehmet seni görüyor" and their faces.
class _SeenBy extends StatelessWidget {
  const _SeenBy(this.followers);

  final List<Member> followers;

  @override
  Widget build(BuildContext context) => Padding(
    padding: FbSpace.page,
    child: Row(
      spacing: FbSpace.item,
      children: [
        Expanded(
          child: Text(
            context.l10n.tripsSeeYou(
              n: followers.length,
              names: context.format.names([
                for (final one in followers) one.firstName,
              ]),
            ),
            style: context.type.body,
          ),
        ),
        ExcludeSemantics(
          child: FbAvatarStack(
            people: [
              for (final one in followers)
                (
                  name: one.name,
                  colorIndex: one.colorIndex,
                  photoUrl: one.photoUrl,
                ),
            ],
          ),
        ),
      ],
    ),
  );
}

/// "İyi misin?" I should have been there a while ago.
class AreYouOk extends ConsumerStatefulWidget {
  const AreYouOk({
    required this.trip,
    required this.question,
    this.end = FbSpace.margin,
    super.key,
  });

  final Trip trip;
  final Checkin question;
  final double end;

  @override
  ConsumerState<AreYouOk> createState() => _AreYouOkState();
}

class _AreYouOkState extends ConsumerState<AreYouOk> {
  bool _isBusy = false;

  Future<void> _answer(Future<void> Function() send) async {
    setState(() => _isBusy = true);
    try {
      await send();
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    final t = context.type;
    final question = widget.question;
    final awaitedAt = widget.trip.awaitedAt;
    return Padding(
      // As far from the edges as the buttons below.
      padding: EdgeInsetsDirectional.only(
        start: FbSpace.margin,
        top: 4,
        end: widget.end,
      ),
      child: Semantics(
        liveRegion: true,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: c.sun,
            borderRadius: FbRadius.cardAll,
          ),
          child: Padding(
            padding: const EdgeInsets.all(FbSpace.x4),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                FbTitle(l10n.tripsAreYouOk, style: t.title.tinted(c.onSun)),
                if (awaitedAt != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    l10n.tripsExpected(time: context.format.clock(awaitedAt)),
                    style: t.body.tabular.tinted(c.onSun),
                  ),
                ],
                const SizedBox(height: FbSpace.x4),
                FbButton(
                  l10n.tripsOk,
                  busy: _isBusy,
                  onPressed: () => unawaited(
                    _answer(
                      () => ref
                          .read(checkinActionsProvider)
                          .sayOk(question: question),
                    ),
                  ),
                ),
                const SizedBox(height: FbSpace.x2),
                FbButton.emergency(
                  l10n.tripsHelp,
                  onPressed: _isBusy
                      ? null
                      : () => unawaited(
                          _answer(() => callForHelp(context, ref, question.id)),
                        ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
