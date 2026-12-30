import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class CheckinScreen extends StatelessWidget {
  const CheckinScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.checkinsTitle, body: const SizedBox.shrink());
}
