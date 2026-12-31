import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_hold_button.dart';
import 'package:fambrella/core/ui/fb_measure.dart';
import 'package:fambrella/core/ui/fb_row.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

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

/// The bar at the bottom: two tabs, the SOS button, two tabs. The four words have one
/// size and are never cut.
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

  /// As narrow as its circle, so that the words beside it have room.
  static const _sosPlace = 56.0;

  /// A word leaves this much of its place free.
  static const _air = 2.0;

  @override
  Widget build(BuildContext context) => Material(
    color: context.colors.card,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const FbHairline(),
        SafeArea(top: false, child: LayoutBuilder(builder: _tabs)),
      ],
    ),
  );

  Widget _tabs(BuildContext context, BoxConstraints space) {
    final place = (space.maxWidth - _sosPlace) / items.length;
    // They grow with the text of the phone until the longest fills its place. German is a
    // little smaller than the others from the start.
    final scale = scaleThatFits(
      context,
      [for (final item in items) item.label],
      style: _Tab._styleOf(context, isCurrent: true),
      width: place - _air,
    );
    Widget tab(int index) => SizedBox(
      width: place,
      child: _Tab(
        item: items[index],
        isCurrent: index == current,
        scale: scale,
        onTap: () => onSelected(index),
      ),
    );
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          tab(0),
          tab(1),
          SizedBox(
            width: _sosPlace,
            // The ring around the circle may reach over its neighbours.
            child: OverflowBox(
              fit: OverflowBoxFit.deferToChild,
              maxWidth: double.infinity,
              child: center,
            ),
          ),
          tab(2),
          tab(3),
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
    required this.scale,
    required this.onTap,
  });

  final FbTabItem item;
  final bool isCurrent;

  /// Of the word, the same for all tabs.
  final double scale;
  final VoidCallback onTap;

  static TextStyle _styleOf(BuildContext context, {required bool isCurrent}) =>
      context.type.caption.copyWith(
        color: isCurrent ? context.colors.ink : context.colors.inkSoft,
        fontWeight: isCurrent ? FontWeight.w600 : FontWeight.w500,
      );

  @override
  Widget build(BuildContext context) {
    final tab = _tab(context);
    if (context.textScale <= scale) return tab;
    // The word is smaller here than the person wants to read: holding shows it large.
    return Tooltip(
      message: item.label,
      excludeFromSemantics: true,
      textStyle: context.type.heading.tinted(context.colors.onAction),
      preferBelow: false,
      verticalOffset: 44,
      child: tab,
    );
  }

  Widget _tab(BuildContext context) {
    final c = context.colors;
    final style = _styleOf(context, isCurrent: isCurrent);
    return Semantics(
      button: true,
      selected: isCurrent,
      label: [
        item.label,
        if (item.badge > 0) context.l10n.coreBadge(n: item.badge),
      ].join(context.format.comma),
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
                  Icon(
                    isCurrent ? item.activeIcon : item.icon,
                    color: style.color,
                  ),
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
              OverflowBox(
                fit: OverflowBoxFit.deferToChild,
                maxWidth: double.infinity,
                child: Text(
                  item.label,
                  maxLines: 1,
                  textScaler: TextScaler.linear(scale),
                  style: style,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
