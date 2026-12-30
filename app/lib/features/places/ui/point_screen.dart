import 'package:fambrella/features/places/ui/place_picker.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A point on the map that is no place of the family, for example the goal of a trip.
/// Answers with a [GeoPoint].
class PointScreen extends StatelessWidget {
  const PointScreen({super.key});

  @override
  Widget build(BuildContext context) => PlacePicker(
    icon: PlaceKind.other.icon,
    title: FbTitle(context.l10n.placesPointTitle),
    action: context.l10n.placesChoose,
    onChosen: (at, _) async => context.pop(at),
  );
}
