import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:flutter/material.dart';

enum _Kind {
  primary,
  outline,
  quiet,
  destructive,
  destructiveOutline,
  emergency,
}

/// One primary button per screen, everything else is outline or quiet.
///
/// The label says what happens ("Siren çal"). Long words wrap to two lines.
class FbButton extends StatelessWidget {
  const FbButton(
    this.label, {
    required this.onPressed,
    this.icon,
    this.busy = false,
    this.expand = true,
    this.dense = false,
    this.tall = false,
    super.key,
  }) : _kind = _Kind.primary;

  const FbButton.outline(
    this.label, {
    required this.onPressed,
    this.icon,
    this.busy = false,
    this.expand = true,
    this.dense = false,
    this.tall = false,
    super.key,
  }) : _kind = _Kind.outline;

  const FbButton.quiet(
    this.label, {
    required this.onPressed,
    this.icon,
    this.busy = false,
    this.expand = false,
    this.dense = false,
    super.key,
  }) : tall = false,
       _kind = _Kind.quiet;

  /// Quiet, with the text in the colour of danger. For deleting and leaving.
  /// [outlined] is for the button that confirms it.
  const FbButton.destructive(
    this.label, {
    required this.onPressed,
    this.icon,
    this.busy = false,
    this.expand = false,
    this.dense = false,
    bool outlined = false,
    super.key,
  }) : tall = false,
       _kind = outlined ? _Kind.destructiveOutline : _Kind.destructive;

  /// Filled red. Only for emergencies.
  const FbButton.emergency(
    this.label, {
    required this.onPressed,
    this.icon,
    this.busy = false,
    this.expand = true,
    this.dense = false,
    this.tall = false,
    super.key,
  }) : _kind = _Kind.emergency;

  final String label;

  /// Null shows the button as not available.
  final VoidCallback? onPressed;
  final IconData? icon;

  /// Shows progress in place of the label and ignores taps.
  final bool busy;

  /// Takes the full width.
  final bool expand;

  /// 40 px high instead of 56, for use inside rows and banners.
  final bool dense;

  /// 72 px high with larger words: the answers below a full-screen alert.
  final bool tall;
  final _Kind _kind;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final enabled = onPressed != null || busy;
    final (background, foreground, side) = switch (_kind) {
      _Kind.primary => (c.action, c.onAction, BorderSide.none),
      _Kind.outline => (c.card, c.ink, BorderSide(color: c.line)),
      _Kind.quiet => (null, c.ink, BorderSide.none),
      _Kind.destructive => (null, c.sosText, BorderSide.none),
      _Kind.destructiveOutline => (
        c.card,
        c.sosText,
        BorderSide(color: c.line),
      ),
      _Kind.emergency => (c.sos, c.onSos, BorderSide.none),
    };
    final filled = _kind == _Kind.primary || _kind == _Kind.emergency;
    final fill = enabled || !filled ? background : c.line;
    final color = enabled ? foreground : c.inkSoft;

    final text = Text(
      label,
      textAlign: TextAlign.center,
      maxLines: 2,
      overflow: TextOverflow.ellipsis,
      style: (tall ? context.type.heading : context.type.label).tinted(color),
    );
    final content = Row(
      mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (icon != null) ...[
          Icon(icon, size: dense ? 20 : FbSize.icon, color: color),
          SizedBox(width: dense ? 6 : 8),
        ],
        Flexible(child: text),
      ],
    );

    final button = FbTap(
      onTap: busy ? null : onPressed,
      color: fill,
      side: side,
      borderRadius: dense
          ? FbRadius.fieldAll
          : tall
          ? FbRadius.cardAll
          : FbRadius.buttonAll,
      pressedColor: filled ? c.onAction.withValues(alpha: 0.14) : null,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          minHeight: dense
              ? 40
              : tall
              ? FbSize.tallButton
              : FbSize.button,
        ),
        child: Padding(
          padding: EdgeInsets.symmetric(
            horizontal: dense ? 14 : 20,
            vertical: dense ? 6 : 12,
          ),
          child: Stack(
            alignment: Alignment.center,
            children: [
              Visibility.maintain(visible: !busy, child: content),
              if (busy) FbSpinner(color: color),
            ],
          ),
        ),
      ),
    );

    return Semantics(
      button: true,
      enabled: onPressed != null && !busy,
      // A dense button is 40 px high but still gets a 48 px target.
      child: dense
          ? Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: button,
            )
          : button,
    );
  }
}

/// The small round progress sign, for buttons and short waits.
class FbSpinner extends StatelessWidget {
  const FbSpinner({this.color, this.size = 20, super.key});

  final Color? color;
  final double size;

  @override
  Widget build(BuildContext context) => SizedBox.square(
    dimension: size,
    child: CircularProgressIndicator(
      strokeWidth: 2,
      strokeCap: StrokeCap.round,
      color: color ?? context.colors.inkSoft,
    ),
  );
}
