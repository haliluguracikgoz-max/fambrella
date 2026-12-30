import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:flutter/material.dart';

/// On and off. Blue when on, so that it never competes with the yellow accent.
class FbSwitch extends StatelessWidget {
  const FbSwitch({required this.value, required this.onChanged, super.key})
    : label = null;

  /// At the end of a title, or of a row that leads somewhere: spoken by itself as
  /// [label], and as large for the finger as a button. Where the row is about nothing
  /// else use `FbSwitchRow`.
  const FbSwitch.alone({
    required String this.label,
    required this.value,
    required this.onChanged,
    super.key,
  });

  final String? label;
  final bool value;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final off = c.isDark ? const Color(0xFF3A4763) : const Color(0xFFC3CAD8);
    final track = value ? c.rain : off;
    final toggle = onChanged == null ? null : () => onChanged!(!value);
    final isAlone = label != null;
    final drawn = AnimatedOpacity(
      opacity: onChanged == null ? 0.5 : 1,
      duration: FbMotion.fast,
      child: AnimatedContainer(
        duration: FbMotion.fast,
        curve: FbMotion.ease,
        width: 50,
        height: 30,
        padding: const EdgeInsets.all(3),
        decoration: ShapeDecoration(color: track, shape: const StadiumBorder()),
        alignment: value
            ? AlignmentDirectional.centerEnd
            : AlignmentDirectional.centerStart,
        child: DecoratedBox(
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: value && c.isDark ? FbColors.inkOnTint : Colors.white,
          ),
          child: const SizedBox.square(dimension: 24),
        ),
      ),
    );
    return Semantics(
      container: isAlone,
      label: label,
      toggled: value,
      enabled: onChanged != null,
      onTap: toggle,
      child: GestureDetector(
        behavior: isAlone ? HitTestBehavior.opaque : null,
        onTap: toggle,
        child: isAlone
            ? SizedBox(
                width: 56,
                height: FbSize.touch,
                child: Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: drawn,
                ),
              )
            : drawn,
      ),
    );
  }
}

/// A round check for things that get done: tasks, shopping, doses.
class FbCheck extends StatelessWidget {
  const FbCheck({
    required this.value,
    required this.onChanged,
    required this.label,
    super.key,
  });

  final bool value;
  final ValueChanged<bool>? onChanged;

  /// Spoken: what is checked.
  final String label;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      checked: value,
      label: label,
      enabled: onChanged != null,
      onTap: onChanged == null ? null : () => onChanged!(!value),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onChanged == null ? null : () => onChanged!(!value),
        child: SizedBox.square(
          dimension: FbSize.touch,
          child: Center(child: FbCheckMark(value: value)),
        ),
      ),
    );
  }
}

/// Only the circle, for a row that is itself what one touches.
class FbCheckMark extends StatelessWidget {
  const FbCheckMark({required this.value, super.key})
    : place = null,
      isIdle = false;

  /// Where the order counts: 1, 2, 3 instead of the tick, and 0 for what is not chosen.
  const FbCheckMark.place(int this.place, {this.isIdle = false, super.key})
    : value = place > 0;

  final bool value;
  final int? place;

  /// Chosen and kept, but without effect for now. Not green, which would say that it
  /// works.
  final bool isIdle;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (disc, sign) = isIdle
        ? (c.plus, c.ink)
        : (c.safe, c.isDark ? FbColors.inkOnTint : Colors.white);
    return AnimatedContainer(
      duration: FbMotion.fast,
      width: 26,
      height: 26,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: value ? disc : c.card,
        border: Border.all(color: value ? disc : c.ring, width: 1.5),
      ),
      child: switch (place) {
        null => AnimatedOpacity(
          opacity: value ? 1 : 0,
          duration: FbMotion.fast,
          child: Icon(FbIcons.check, size: 16, color: sign),
        ),
        0 => null,
        final place => Text(
          context.format.number(place),
          textScaler: TextScaler.noScaling,
          style: context.type.caption.tabular
              .tinted(sign)
              .copyWith(fontWeight: FontWeight.w600, height: 1),
        ),
      },
    );
  }
}

/// Only the ring of a choice, for a row that is itself what one touches.
class FbRadioMark extends StatelessWidget {
  const FbRadioMark({required this.value, super.key});

  final bool value;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return AnimatedContainer(
      duration: FbMotion.fast,
      curve: FbMotion.ease,
      width: FbSize.icon,
      height: FbSize.icon,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(
          color: value ? c.rain : c.ring,
          width: value ? 7 : 1.5,
        ),
      ),
    );
  }
}
