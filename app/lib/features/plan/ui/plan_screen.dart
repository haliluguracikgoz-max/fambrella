import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class PlanScreen extends StatelessWidget {
  const PlanScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.planTitle, body: const SizedBox.shrink());
}
