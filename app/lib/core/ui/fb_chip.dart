import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:flutter/material.dart';

/// A small choice: "15 dk", "Her gün", a person. Put several into a [FbChips].
class FbChip extends StatelessWidget {
  const FbChip({
    required this.label,
    required this.onTap,
    this.selected = false,
    this.icon,
    this.leading,
    super.key,
  });

  final String label;
  final VoidCallback? onTap;
  final bool selected;
  final IconData? icon;

  /// A small `FbAvatar` (24).
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final color = selected ? c.onAction : c.ink;
    return Semantics(
      button: true,
      selected: selected,
      // 40 px to look at, 48 px to hit.
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        excludeFromSemantics: true,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: FbTap(
            onTap: onTap,
            color: selected ? c.action : c.card,
            borderRadius: FbRadius.fieldAll,
            side: BorderSide(color: selected ? c.action : c.line),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 40, minWidth: 48),
              child: Padding(
                padding: EdgeInsetsDirectional.fromSTEB(
                  leading == null ? 14 : 8,
                  6,
                  14,
                  6,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (leading != null) ...[
                      leading!,
                      const SizedBox(width: 8),
                    ],
                    if (icon != null) ...[
                      Icon(icon, size: 20, color: color),
                      const SizedBox(width: 6),
                    ],
                    Flexible(
                      child: Text(
                        label,
                        style: context.type.label.tabular.tinted(color),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Chips that wrap to the next line.
class FbChips extends StatelessWidget {
  const FbChips({required this.children, super.key});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) =>
      Wrap(spacing: 8, runSpacing: 4, children: children);
}

/// Chips in one row that runs off the edge: days, lengths of time. The one that was
/// chosen stands in the middle, as far as the ends of the row allow, so that one sees
/// that there is more on both sides.
class FbChipRow extends StatefulWidget {
  const FbChipRow({required this.children, required this.chosen, super.key});

  final List<Widget> children;

  /// Its place in the row, or null when nothing is chosen.
  final int? chosen;

  @override
  State<FbChipRow> createState() => _FbChipRowState();
}

class _FbChipRowState extends State<FbChipRow> {
  final _chosen = GlobalKey();

  @override
  void initState() {
    super.initState();
    _show(animate: false);
  }

  @override
  void didUpdateWidget(FbChipRow oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.chosen != widget.chosen) _show(animate: true);
  }

  void _show({required bool animate}) =>
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final chip = _chosen.currentContext;
        if (chip == null || !chip.mounted) return;
        // Only this row: the page around it stays where it is.
        Scrollable.of(chip).position.ensureVisible(
          chip.findRenderObject()!,
          alignment: 0.5,
          duration: animate && !context.reduceMotion
              ? FbMotion.fast
              : Duration.zero,
          curve: FbMotion.ease,
        );
      });

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    scrollDirection: Axis.horizontal,
    padding: FbSpace.page,
    child: Row(
      spacing: 8,
      children: [
        for (final (i, child) in widget.children.indexed)
          KeyedSubtree(key: i == widget.chosen ? _chosen : null, child: child),
      ],
    ),
  );
}

/// Two to four choices of which exactly one is active, like tam, yaklaşık, kapalı.
class FbSegments<T extends Object> extends StatelessWidget {
  const FbSegments({
    required this.options,
    required this.value,
    required this.onChanged,
    super.key,
  });

  final Map<T, String> options;
  final T value;
  final ValueChanged<T>? onChanged;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final index = options.keys.toList().indexOf(value);
    final count = options.length;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.isDark ? c.card : const Color(0xFFE9ECF2),
        borderRadius: FbRadius.buttonAll,
        border: c.isDark ? Border.all(color: c.line) : null,
      ),
      child: Padding(
        padding: const EdgeInsets.all(4),
        child: Stack(
          children: [
            if (index >= 0)
              Positioned.fill(
                child: AnimatedAlign(
                  duration: context.reduceMotion
                      ? Duration.zero
                      : FbMotion.fast,
                  curve: FbMotion.ease,
                  alignment: AlignmentDirectional(
                    count == 1 ? 0 : -1 + 2 * index / (count - 1),
                    0,
                  ),
                  child: FractionallySizedBox(
                    widthFactor: 1 / count,
                    heightFactor: 1,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: c.isDark ? c.line : c.card,
                        borderRadius: FbRadius.fieldAll,
                      ),
                    ),
                  ),
                ),
              ),
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final MapEntry(key: option, value: label)
                      in options.entries)
                    Expanded(
                      child: Semantics(
                        inMutuallyExclusiveGroup: true,
                        selected: option == value,
                        button: true,
                        child: FbTap(
                          onTap: onChanged == null
                              ? null
                              : () => onChanged!(option),
                          borderRadius: FbRadius.fieldAll,
                          pressedColor: Colors.transparent,
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(minHeight: 44),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 6,
                                vertical: 6,
                              ),
                              child: Center(
                                child: Text(
                                  label,
                                  textAlign: TextAlign.center,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: context.type.label.tinted(
                                    option == value ? c.ink : c.inkSoft,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
