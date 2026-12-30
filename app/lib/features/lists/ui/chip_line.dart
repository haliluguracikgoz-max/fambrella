import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Chips in one line that runs off the edges of the screen. The chosen one stands in the
/// middle at first, as far as the ends of the line allow.
class ChipLine extends StatefulWidget {
  const ChipLine({required this.children, this.chosen, super.key});

  final List<Widget> children;

  /// Which of the [children].
  final int? chosen;

  @override
  State<ChipLine> createState() => _ChipLineState();
}

class _ChipLineState extends State<ChipLine> {
  final _chosen = GlobalKey();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final chosen = _chosen.currentContext;
      if (chosen == null) return;
      // Only this line, not the page around it.
      Scrollable.of(
        chosen,
      ).position.ensureVisible(chosen.findRenderObject()!, alignment: 0.5);
    });
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    scrollDirection: Axis.horizontal,
    padding: FbSpace.page,
    child: Row(
      spacing: 8,
      children: [
        for (final (i, child) in widget.children.indexed)
          i == widget.chosen ? KeyedSubtree(key: _chosen, child: child) : child,
      ],
    ),
  );
}
