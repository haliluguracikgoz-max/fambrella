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
    final comes = people.any((one) => one.$2.onArrive);
    final goes = people.any((one) => one.$2.onLeave);
    if (n > 2) {
      return comes && goes
          ? l10n.placesManyToldBoth(n: n)
          : comes
          ? l10n.placesManyToldArrive(n: n)
          : l10n.placesManyToldLeave(n: n);
    }
    final names = format.names([for (final (member, _) in people) member.name]);
    return comes && goes
        ? l10n.placesToldBoth(n: n, names: names)
        : comes
        ? l10n.placesToldArrive(n: n, names: names)
        : l10n.placesToldLeave(n: n, names: names);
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
