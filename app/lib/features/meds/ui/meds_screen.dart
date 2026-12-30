import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class MedsScreen extends StatelessWidget {
  const MedsScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.medsTitle, body: const SizedBox.shrink());
}
