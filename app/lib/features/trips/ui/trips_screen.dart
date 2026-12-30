import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class TripsScreen extends StatelessWidget {
  const TripsScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.tripsTitle, body: const SizedBox.shrink());
}
