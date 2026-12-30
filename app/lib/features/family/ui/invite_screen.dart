import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Inviting by link, QR code, code or e-mail.
class InviteScreen extends StatelessWidget {
  const InviteScreen({super.key});

  @override
  Widget build(BuildContext context) => FbPage(
    title: context.l10n.familyInviteTitle,
    body: const SizedBox.shrink(),
  );
}
