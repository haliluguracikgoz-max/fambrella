import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class HistoryScreen extends StatelessWidget {
  const HistoryScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.historyTitle, body: const SizedBox.shrink());
}
