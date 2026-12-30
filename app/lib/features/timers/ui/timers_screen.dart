import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class TimersScreen extends StatelessWidget {
  const TimersScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.timersTitle, body: const SizedBox.shrink());
}
