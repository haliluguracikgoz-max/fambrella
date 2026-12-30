import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class ProtectionScreen extends StatelessWidget {
  const ProtectionScreen({super.key});

  @override
  Widget build(BuildContext context) => FbPage(
    title: context.l10n.protectionTitle,
    body: const SizedBox.shrink(),
  );
}
