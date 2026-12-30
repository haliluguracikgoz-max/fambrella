import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class ListsScreen extends StatelessWidget {
  const ListsScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.listsTitle, body: const SizedBox.shrink());
}
