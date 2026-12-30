import 'package:fambrella/features/meds/data/dose.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One dose as a sign. Every state has its own shape, and only the missed one a colour.
class DoseSign extends StatelessWidget {
  const DoseSign(this.state, {super.key});

  final DoseState state;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return switch (state) {
      DoseState.taken => Icon(FbIcons.check, size: 18, color: c.inkSoft),
      DoseState.late => Icon(FbIcons.clock, size: 18, color: c.inkSoft),
      DoseState.skipped => Container(
        width: 12,
        height: 2,
        decoration: BoxDecoration(
          color: c.inkSoft,
          borderRadius: const BorderRadius.all(Radius.circular(1)),
        ),
      ),
      DoseState.missed => Container(
        width: 16,
        height: 16,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(color: c.warn, width: 2),
        ),
      ),
      DoseState.upcoming => _Dot(c.inkSoft.withValues(alpha: 0.45)),
      DoseState.due => _Dot(c.ink),
    };
  }
}

class _Dot extends StatelessWidget {
  const _Dot(this.color);

  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    width: 5,
    height: 5,
    decoration: BoxDecoration(color: color, shape: BoxShape.circle),
  );
}
