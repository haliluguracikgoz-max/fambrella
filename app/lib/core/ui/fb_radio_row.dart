import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:flutter/material.dart';

/// One of a few answers to the question above them, with what it means. For a long list
/// to pick from use `FbChoiceRow`.
class FbRadioRow extends StatelessWidget {
  const FbRadioRow({
    required this.title,
    required this.selected,
    required this.onTap,
    this.subtitle,
    super.key,
  });

  final String title;
  final String? subtitle;
  final bool selected;
  final VoidCallback? onTap;

  static const _circle = 24.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    return MergeSemantics(
      child: Semantics(
        inMutuallyExclusiveGroup: true,
        checked: selected,
        child: FbTap(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // In the middle of the first line, however large the words are.
                Padding(
                  padding: EdgeInsets.only(
                    top: _circle * (context.textScale - 1).clamp(0, 2) / 2,
                  ),
                  child: AnimatedContainer(
                    duration: FbMotion.fast,
                    width: _circle,
                    height: _circle,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: selected
                            ? c.rain
                            : c.inkSoft.withValues(alpha: 0.6),
                        width: selected ? 7 : 1.5,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: t.body),
                      if (subtitle != null)
                        Text(subtitle!, style: t.caption.tinted(c.inkSoft)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
