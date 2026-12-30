import 'dart:async';

import 'package:fambrella/features/places/data/place_alerts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Who hears of my own coming and going, in one quiet line. Nothing about this is hidden
/// from the person it is about.
class WhoIsTold extends ConsumerWidget {
  const WhoIsTold(this.wishes, {super.key});

  final Wishes wishes;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final family = ref.watch(familyNowProvider);
    final people = [
      for (final member in family?.others ?? const <Member>[])
        // Whoever has Fambrella off hears nothing.
        if (!(member.presence?.isOff ?? false))
          if (wishes[member.id] case final wish? when !wish.isNothing)
            (member, wish),
    ];
    if (people.isEmpty) return const SizedBox.shrink();
    return FbTap(
      onTap: () => unawaited(
        showFbSheet<void>(context, builder: (_) => _ToldSheet(people)),
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: FbSize.touch),
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: FbSpace.margin,
            vertical: FbSpace.item,
          ),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            heightFactor: 1,
            child: Text(
              _sentence(context.format, people),
              style: context.type.body.tinted(context.colors.inkSoft),
            ),
          ),
        ),
      ),
    );
  }

  static String _sentence(FbFormat format, List<(Member, Wish)> people) {
    final l10n = format.l10n;
    final n = people.length;
    final names = format.names([for (final (member, _) in people) member.name]);
    final isMany = n > 2;
    final first = people.first.$2;
    // "Both" only when it is true of everybody. Who hears what is one tap away.
    if (people.any((one) => one.$2 != first)) {
      return isMany
          ? l10n.placesManyToldEither(n: n)
          : l10n.placesToldEither(n: n, names: names);
    }
    return switch (first) {
      Wish(onArrive: true, onLeave: true) =>
        isMany
            ? l10n.placesManyToldBoth(n: n)
            : l10n.placesToldBoth(n: n, names: names),
      Wish(onArrive: true) =>
        isMany
            ? l10n.placesManyToldArrive(n: n)
            : l10n.placesToldArrive(n: n, names: names),
      Wish() =>
        isMany
            ? l10n.placesManyToldLeave(n: n)
            : l10n.placesToldLeave(n: n, names: names),
    };
  }
}

class _ToldSheet extends StatelessWidget {
  const _ToldSheet(this.people);

  final List<(Member, Wish)> people;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbSheet(
      title: l10n.placesToldTitle,
      message: l10n.placesToldBody,
      actions: [
        FbButton.outline(
          l10n.placesOpenSharing,
          onPressed: () {
            final router = GoRouter.of(context);
            Navigator.of(context).pop();
            unawaited(router.push(Links.sharing));
          },
        ),
      ],
      children: [
        FbGroup.people(
          children: [
            for (final (member, wish) in people)
              FbRow(
                leading: MemberAvatar(member, showState: false),
                title: member.name,
                value: switch (wish) {
                  Wish(onArrive: true, onLeave: true) =>
                    l10n.placesWhenYouComeAndGo,
                  Wish(onArrive: true) => l10n.placesWhenYouCome,
                  Wish() => l10n.placesWhenYouGo,
                },
              ),
          ],
        ),
      ],
    );
  }
}
