import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class SafetyScreen extends StatelessWidget {
  const SafetyScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.safetyTitle, body: const SizedBox.shrink());
}
