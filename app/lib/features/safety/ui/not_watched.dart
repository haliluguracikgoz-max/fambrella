import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Why nothing on the page can happen at the moment. Nobody may believe that it does.
class NotWatched extends StatelessWidget {
  const NotWatched(this.words, {this.onTap, super.key});

  final String words;

  /// Leads to where it is put right.
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => FbRow(
    leading: Icon(FbIcons.warningCircle, color: context.colors.warn),
    title: words,
    onTap: onTap,
    arrow: onTap != null,
  );
}
