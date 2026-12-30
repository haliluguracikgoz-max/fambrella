import 'dart:async';

import 'package:fambrella/features/places/places_module.dart';
import 'package:fambrella/features/places/ui/new_place_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Who is where, without a map.
class PlacesScreen extends ConsumerWidget {
  const PlacesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final places = ref.watch(placesProvider);
    final family = ref.watch(familyNowProvider);
    final mayAdd = family?.canEditPlaces ?? false;
    final isEmpty =
        !places.hasError && (places.valueOrNull?.value.isEmpty ?? false);
    if (isEmpty && mayAdd) return const NewPlaceScreen(isFirst: true);

    return FbPage(
      title: l10n.placesTitle,
      actions: [
        if (mayAdd)
          FbIconButton(
            FbIcons.plus,
            label: l10n.placesAdd,
            onPressed: () => unawaited(context.push(newPlacePath)),
          ),
      ],
      onRefresh: ref.read(placesProvider.notifier).refresh,
      body: FbData(
        value: places,
        onRetry: ref.read(placesProvider.notifier).refresh,
        isEmpty: (places) => places.isEmpty,
        empty: FbEmpty(
          icon: PlaceKind.other.icon,
          title: l10n.placesNone,
          body: l10n.placesNoneBody,
        ),
        builder: (context, places) => FbLiveBuilder(
          every: const Duration(minutes: 1),
          builder: (context) => FbGroup.people(
            children: [
              for (final place in context.format.placesInOrder(places))
                PlaceRow(
                  name: context.format.place(place.name, place.kind),
                  icon: place.kind.icon,
                  onTap: () => unawaited(context.push(Links.place(place.id))),
                  trailing: _faces(family?.peopleAt(place.id) ?? const []),
                ),
            ],
          ),
        ),
      ),
    );
  }

  /// Larger than usual, because here they are the answer.
  Widget? _faces(List<Member> people) => people.isEmpty
      ? null
      : FbAvatarStack(
          size: 36,
          people: [
            for (final member in people)
              (
                name: member.name,
                colorIndex: member.colorIndex,
                photoUrl: member.photoUrl,
              ),
          ],
        );
}
