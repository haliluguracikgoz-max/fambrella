import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_hold_button.dart';
import 'package:fambrella/core/ui/fb_row.dart';
import 'package:flutter/material.dart';

@immutable
class FbTabItem {
  const FbTabItem({
    required this.icon,
    required this.activeIcon,
    required this.label,
    this.badge = 0,
  });

  final IconData icon;

  /// The filled version, for the current tab.
  final IconData activeIcon;
  final String label;

  /// How many things are new. Shown as a dot, said as a number.
  final int badge;
}

/// The bar at the bottom: two tabs, the SOS button, two tabs.
class FbTabBar extends StatelessWidget {
  const FbTabBar({
    required this.items,
    required this.current,
    required this.onSelected,
    required this.center,
    super.key,
  }) : assert(items.length == 4, 'Two on each side of the SOS button');

  final List<FbTabItem> items;

  /// Null while the middle one is open.
  final int? current;
  final ValueChanged<int> onSelected;
  final Widget center;

  @override
  Widget build(BuildContext context) {
    Widget tab(int index) => Expanded(
      child: _Tab(
        item: items[index],
        isCurrent: index == current,
        onTap: () => onSelected(index),
      ),
    );
    return Material(
      color: context.colors.card,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const FbHairline(),
          SafeArea(
            top: false,
            // Five labels share the width of the phone, so they grow less than text.
            child: MediaQuery.withClampedTextScaling(
              maxScaleFactor: 1.3,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      tab(0),
                      tab(1),
                      Expanded(child: Center(child: center)),
                      tab(2),
                      tab(3),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The red circle in the middle of [FbTabBar]. While the SOS screen is open it is only
/// an outline: the button has moved up, there are not two of them.
class FbSosTab extends StatelessWidget {
  const FbSosTab({
    required this.isCurrent,
    required this.onTap,
    required this.onHeld,
    super.key,
  });

  final bool isCurrent;
  final VoidCallback onTap;
  final VoidCallback onHeld;

  static const _size = 48.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final l10n = context.l10n;
    Text word(Color color) => Text(
      l10n.coreSos,
      textScaler: TextScaler.noScaling,
      style: context.type.label.tinted(color),
    );
    if (!isCurrent) {
      return FbHoldButton(
        label: l10n.coreSosSpoken,
        tapLabel: l10n.coreSosOptions,
        size: _size,
        onHeld: onHeld,
        onTap: onTap,
        child: word(c.onSos),
      );
    }
    return Semantics(
      selected: true,
      label: l10n.coreSosSpoken,
      excludeSemantics: true,
      child: SizedBox.square(
        dimension: _size + 2 * FbHoldButton.ringSpace,
        child: Center(
          child: Container(
            width: _size,
            height: _size,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(color: c.line, width: 1.5),
            ),
            child: word(c.sosText),
          ),
        ),
      ),
    );
  }
}

class _Tab extends StatelessWidget {
  const _Tab({
    required this.item,
    required this.isCurrent,
    required this.onTap,
  });

  final FbTabItem item;
  final bool isCurrent;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final color = isCurrent ? c.ink : c.inkSoft;
    return Semantics(
      button: true,
      selected: isCurrent,
      label: [
        item.label,
        if (item.badge > 0) context.l10n.coreBadge(n: item.badge),
      ].join(', '),
      excludeSemantics: true,
      onTap: onTap,
      child: InkResponse(
        onTap: onTap,
        containedInkWell: true,
        highlightShape: BoxShape.rectangle,
        borderRadius: FbRadius.fieldAll,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 64),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Stack(
                clipBehavior: Clip.none,
                children: [
                  Icon(isCurrent ? item.activeIcon : item.icon, color: color),
                  if (item.badge > 0)
                    PositionedDirectional(
                      top: -1,
                      end: -3,
                      child: Container(
                        width: 11,
                        height: 11,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: c.rain,
                          border: Border.all(color: c.card, width: 2),
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 4),
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  item.label,
                  maxLines: 1,
                  style: context.type.caption.copyWith(
                    color: color,
                    fontWeight: isCurrent ? FontWeight.w600 : FontWeight.w500,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
