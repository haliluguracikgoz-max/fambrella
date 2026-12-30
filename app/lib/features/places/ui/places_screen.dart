import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class PlacesScreen extends StatelessWidget {
  const PlacesScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.placesTitle, body: const SizedBox.shrink());
}
