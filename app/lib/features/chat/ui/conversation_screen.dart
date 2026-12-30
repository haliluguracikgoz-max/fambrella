import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class ConversationScreen extends StatelessWidget {
  const ConversationScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) => FbPage(
    title: context.l10n.chatConversationTitle,
    body: const SizedBox.shrink(),
  );
}
