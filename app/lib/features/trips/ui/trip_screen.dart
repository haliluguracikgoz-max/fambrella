import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class TripScreen extends StatelessWidget {
  const TripScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.tripsTripTitle, body: const SizedBox.shrink());
}
