import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_measure.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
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
/// The label says what happens ("Siren çal"). A long one takes a second line, it is never
/// cut.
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

  /// The next step or an answer, which a panel over the map keeps in sight.
  bool get isFilled => _kind == _Kind.primary || _kind == _Kind.emergency;

  /// Between the edge and the words.
  static const _side = 20.0;

  /// A short word in a small filled button would look like a square.
  static const _narrowest = 104.0;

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
    final fill = enabled || !isFilled ? background : c.line;
    final color = enabled ? foreground : c.inkSoft;

    final text = FbWholeWords(
      balanced: true,
      child: Text(
        label,
        textAlign: TextAlign.center,
        style: (tall ? context.type.heading : context.type.label).tinted(color),
      ),
    );
    final margin = _InPair.of(context) ? 10.0 : _side;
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
      pressedColor: isFilled ? c.onAction.withValues(alpha: 0.14) : null,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          minWidth: dense && isFilled ? _narrowest : 0,
          minHeight: dense
              ? 40
              : tall
              ? FbSize.tallButton
              : FbSize.button,
        ),
        child: Padding(
          padding: EdgeInsets.symmetric(
            horizontal: dense ? 14 : margin,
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

/// Two buttons side by side, equally wide and equally high: "Ara" and "Mesaj".
class FbTwoButtons extends StatelessWidget {
  const FbTwoButtons(this.first, this.second, {super.key});

  final FbButton first;
  final FbButton second;

  @override
  Widget build(BuildContext context) => _InPair(
    child: IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.item,
        children: [
          Expanded(child: first),
          Expanded(child: second),
        ],
      ),
    ),
  );
}

/// Has less room at the sides of its words.
class _InPair extends InheritedWidget {
  const _InPair({required super.child});

  static bool of(BuildContext context) =>
      context.getInheritedWidgetOfExactType<_InPair>() != null;

  @override
  bool updateShouldNotify(_InPair oldWidget) => false;
}

/// Yes and no of the same weight: side by side, the quiet "no" at the start. Where the
/// words need more room they stand below each other, "yes" on top.
class FbAnswers extends StatelessWidget {
  const FbAnswers({
    required this.no,
    required this.onNo,
    required this.yes,
    required this.onYes,
    this.busy = false,
    super.key,
  });

  final String no;
  final VoidCallback? onNo;
  final String yes;
  final VoidCallback? onYes;

  /// Shows progress in place of [yes] and ignores both.
  final bool busy;

  /// 1 to 1.4.
  static const _shares = (no: 5, yes: 7);

  @override
  Widget build(BuildContext context) {
    final noButton = FbButton.quiet(
      no,
      expand: true,
      onPressed: busy ? null : onNo,
    );
    final yesButton = FbButton(yes, busy: busy, onPressed: onYes);
    return LayoutBuilder(
      builder: (context, constraints) {
        final share =
            (constraints.maxWidth - FbSpace.x2) / (_shares.no + _shares.yes);
        final besideEachOther =
            context.textScale <= 1.15 &&
            _isOneLine(context, no, share * _shares.no) &&
            _isOneLine(context, yes, share * _shares.yes);
        return besideEachOther
            ? Row(
                spacing: FbSpace.x2,
                children: [
                  Expanded(flex: _shares.no, child: noButton),
                  Expanded(flex: _shares.yes, child: yesButton),
                ],
              )
            : Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: FbSpace.x2,
                children: [yesButton, noButton],
              );
      },
    );
  }

  static bool _isOneLine(BuildContext context, String words, double width) =>
      widthOf(context, words, context.type.label) <= width - 2 * FbButton._side;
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
