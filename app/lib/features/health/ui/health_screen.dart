import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class HealthScreen extends StatelessWidget {
  const HealthScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.healthTitle, body: const SizedBox.shrink());
}
