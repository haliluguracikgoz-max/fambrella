import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class ListScreen extends StatelessWidget {
  const ListScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) =>
      FbPage(title: context.l10n.listsListTitle, body: const SizedBox.shrink());
}
