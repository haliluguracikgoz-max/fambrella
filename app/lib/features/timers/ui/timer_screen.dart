import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class TimerScreen extends StatelessWidget {
  const TimerScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) => FbPage(
    title: context.l10n.timersTimerTitle,
    body: const SizedBox.shrink(),
  );
}
