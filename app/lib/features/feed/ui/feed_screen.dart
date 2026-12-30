import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class FeedScreen extends StatelessWidget {
  const FeedScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.feedTitle, body: const SizedBox.shrink());
}
