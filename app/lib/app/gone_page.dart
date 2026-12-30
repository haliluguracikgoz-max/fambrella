import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// For an address that does not exist (any more).
class GonePage extends StatelessWidget {
  const GonePage({super.key});

  @override
  Widget build(BuildContext context) => FbPage(
    body: FbGone(
      action: FbButton.outline(
        context.l10n.coreGoHome,
        expand: false,
        onPressed: () => context.go(Links.home),
      ),
    ),
  );
}
