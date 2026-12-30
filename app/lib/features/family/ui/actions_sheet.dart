import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Something one rarely does, behind three dots.
typedef RareAction = ({
  IconData icon,
  String title,
  bool isRed,
  Future<void> Function() act,
});

/// The rows behind three dots. The sheet closes before anything happens.
Future<void> showActions(
  BuildContext context,
  List<RareAction> actions, {
  String? title,
}) async {
  final chosen = await showFbSheet<RareAction>(
    context,
    builder: (context) => FbSheet(
      title: title,
      children: [
        for (final action in actions)
          FbRow(
            icon: action.icon,
            title: action.title,
            titleColor: action.isRed ? context.colors.sosText : null,
            onTap: () => Navigator.of(context).pop(action),
          ),
      ],
    ),
  );
  if (chosen != null && context.mounted) await chosen.act();
}
