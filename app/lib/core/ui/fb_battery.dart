import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:flutter/material.dart';

/// The battery of a phone: the percentage and a small sign.
class FbBattery extends StatelessWidget {
  const FbBattery(this.percent, {this.charging = false, super.key});

  final int percent;
  final bool charging;

  bool get _low => percent <= 15 && !charging;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final color = _low ? c.warn : c.inkSoft;
    return Semantics(
      label: context.format.battery(percent, charging: charging),
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            context.format.percent(percent),
            style: context.type.caption.tinted(color).tabular,
          ),
          const SizedBox(width: 4),
          Icon(_icon, size: 20, color: color),
        ],
      ),
    );
  }

  IconData get _icon {
    if (charging) return FbIcons.batteryCharging;
    return switch (percent) {
      <= 5 => FbIcons.batteryEmpty,
      <= 25 => FbIcons.batteryLow,
      <= 60 => FbIcons.batteryMedium,
      <= 90 => FbIcons.batteryHigh,
      _ => FbIcons.batteryFull,
    };
  }
}
