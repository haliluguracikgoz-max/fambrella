import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class PlaceScreen extends StatelessWidget {
  const PlaceScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) => FbPage(
    title: context.l10n.placesPlaceTitle,
    body: const SizedBox.shrink(),
  );
}
