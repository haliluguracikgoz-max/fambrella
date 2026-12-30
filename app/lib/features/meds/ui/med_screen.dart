import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class MedScreen extends StatelessWidget {
  const MedScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.medsMedTitle, body: const SizedBox.shrink());
}
