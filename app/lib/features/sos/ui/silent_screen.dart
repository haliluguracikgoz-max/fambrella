import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class SilentScreen extends StatelessWidget {
  const SilentScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.sosSilent, body: const SizedBox.shrink());
}
