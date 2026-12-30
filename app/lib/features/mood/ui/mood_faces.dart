import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

String moodName(L10n l10n, int level) => switch (level) {
  1 => l10n.moodLevel1,
  2 => l10n.moodLevel2,
  3 => l10n.moodLevel3,
  4 => l10n.moodLevel4,
  _ => l10n.moodLevel5,
};

/// One of the five drawn faces. The chosen one is yellow.
class MoodFace extends StatelessWidget {
  const MoodFace(this.level, {this.isLit = false, this.size = 48, super.key});

  final int level;
  final bool isLit;
  final double size;

  /// The air around the disc in the drawing. Take it off a margin to put the disc
  /// itself on the line.
  static double airOf(double size) => size / 24;

  @override
  Widget build(BuildContext context) => isLit
      ? FbPicture('mood-$level-lit', height: size, themed: false)
      : FbPicture('mood-$level', height: size);
}

/// A single line of five faces: one tap is enough.
class MoodFaces extends StatelessWidget {
  const MoodFaces({
    required this.selected,
    required this.onSelected,
    this.size = 48,
    super.key,
  }) : assert(size >= FbSize.touch, 'Too small for a finger');

  final int? selected;
  final ValueChanged<int> onSelected;
  final double size;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisAlignment: MainAxisAlignment.spaceBetween,
    children: [
      for (var level = 1; level <= 5; level++)
        Semantics(
          button: true,
          selected: level == selected,
          label: moodName(context.l10n, level),
          excludeSemantics: true,
          onTap: () => _choose(level),
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => _choose(level),
            child: AnimatedSwitcher(
              duration: FbMotion.fast,
              child: MoodFace(
                level,
                key: ValueKey(level == selected),
                isLit: level == selected,
                size: size,
              ),
            ),
          ),
        ),
    ],
  );

  void _choose(int level) {
    HapticFeedback.selectionClick();
    onSelected(level);
  }
}
