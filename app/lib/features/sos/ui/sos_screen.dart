import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class SosScreen extends StatelessWidget {
  const SosScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.sosTitle, body: const SizedBox.shrink());
}
