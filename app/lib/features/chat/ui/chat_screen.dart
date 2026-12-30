import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class ChatScreen extends StatelessWidget {
  const ChatScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage.root(title: context.l10n.chatTitle, body: const SizedBox.shrink());
}
