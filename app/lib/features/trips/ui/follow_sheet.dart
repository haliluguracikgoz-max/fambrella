import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/features/trips/data/trip_words.dart';
import 'package:fambrella/features/trips/ui/trip_card.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// When will they be there, and what can I do? For those who see [traveller].
class FollowSheet extends ConsumerWidget {
  const FollowSheet({
    required this.trip,
    required this.traveller,
    required this.family,
    required this.seenAt,
    super.key,
  });

  final Trip trip;
  final Member traveller;
  final FamilyState family;

  /// How old the position is on the map.
  final DateTime? seenAt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final id = trip.checkinId;
    final question = id == null
        ? null
        : ref.watch(checkinProvider(id)).valueOrNull?.value;
    final needsMe =
        trip.isRunning &&
        question != null &&
        (question.isCallForHelp ||
            question.isOpen && question.hasTaken(CheckinStep.close));
    return FbLiveBuilder(
      builder: (context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          TripHead(
            context.format.trip(
              trip,
              traveller,
              family: family,
              question: question,
              seenAt: seenAt,
            ),
          ),
          const SizedBox(height: FbSpace.x6),
          _Buttons(family: family, traveller: traveller, isUrgent: needsMe),
          if (needsMe) ...[
            const SizedBox(height: FbSpace.x2),
            _NoAnswer(family: family, traveller: traveller, question: question),
          ],
        ],
      ),
    );
  }
}

/// What the other features offer for a person, found by its sign.
PersonAction? _actionOf(
  WidgetRef ref,
  FamilyState family,
  Member member,
  IconData icon,
) =>
    [
      for (final module in ref.watch(featureModulesProvider))
        ...module.personActions,
    ].firstWhereOrNull(
      (action) =>
          action.isQuick &&
          action.icon == icon &&
          action.showsFor(family, member),
    );

/// "Mesaj" and "Ara". When nobody answers, "Ara" is the one filled button and "Siren"
/// stands beside it, for whoever may ring it.
class _Buttons extends ConsumerWidget {
  const _Buttons({
    required this.family,
    required this.traveller,
    required this.isUrgent,
  });

  final FamilyState family;
  final Member traveller;
  final bool isUrgent;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final call = _actionOf(ref, family, traveller, FbIcons.phone);
    final other = _actionOf(
      ref,
      family,
      traveller,
      isUrgent ? FbIcons.siren : FbIcons.chatCircle,
    );
    void Function() press(PersonAction action) =>
        () => action.onPressed(context, ref, traveller);
    FbButton outline(PersonAction action) => FbButton.outline(
      action.label(context.l10n),
      icon: action.icon,
      onPressed: press(action),
    );
    final callButton = switch (call) {
      final call? when isUrgent => FbButton(
        call.label(context.l10n),
        icon: call.icon,
        onPressed: press(call),
      ),
      final call? => outline(call),
      null => null,
    };
    final otherButton = other == null ? null : outline(other);
    return Padding(
      padding: FbSpace.page,
      child: switch ((callButton, otherButton)) {
        (final call?, final other?) =>
          isUrgent ? FbTwoButtons(call, other) : FbTwoButtons(other, call),
        (final only?, null) || (null, final only?) => only,
        _ => const SizedBox.shrink(),
      },
    );
  }
}

/// Go there, say that all is well, and who hears of it next.
class _NoAnswer extends ConsumerWidget {
  const _NoAnswer({
    required this.family,
    required this.traveller,
    required this.question,
  });

  final FamilyState family;
  final Member traveller;
  final Checkin question;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final go = _actionOf(ref, family, traveller, FbIcons.navigationArrow);
    final all = ref.watch(locationsProvider).valueOrNull?.value;
    final (here, there) = (all?[family.myId]?.at, all?[traveller.id]?.at);
    final nextIsFamily =
        question.isOpen && !question.hasTaken(CheckinStep.family);
    return FbGroup(
      footer: nextIsFamily
          ? l10n.tripsNextFamily(
              time: context.format.clock(question.timeOf(CheckinStep.family)),
            )
          : null,
      children: [
        if (go != null)
          FbRow(
            icon: go.icon,
            title: l10n.tripsGoThere,
            value: here == null || there == null
                ? null
                : context.format.distance(here.distanceTo(there)),
            onTap: () => go.onPressed(context, ref, traveller),
          ),
        if (question.isOpen)
          FbRow(
            icon: FbIcons.check,
            title: l10n.tripsSettle,
            onTap: () => unawaited(
              sendOrSay(
                context,
                () => ref.read(checkinActionsProvider).settle(question.id),
              ),
            ),
          ),
      ],
    );
  }
}
