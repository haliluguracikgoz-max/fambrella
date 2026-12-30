import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/core/debug_time.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_sheet.dart';
import 'package:fambrella/core/ui/fb_undisturbed.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';

/// Starts something serious only when it is held: a ring closes, the phone ticks
/// faster and faster, letting go early cancels.
///
/// The finger may move a little, scrolling never steals it. A screen reader cannot
/// hold, so there a double tap asks once and then starts.
class FbHoldButton extends StatelessWidget {
  const FbHoldButton({
    required this.label,
    required this.onHeld,
    this.onTap,
    this.tapLabel,
    this.onReleasedEarly,
    this.hold = const Duration(seconds: 2),
    this.size = 56,
    this.color,
    this.onColor,
    this.haptics = true,
    this.child,
    super.key,
  }) : assert(onTap == null || tapLabel != null, 'Describe the short tap');

  /// Spoken name, and the text on the button when there is no [child].
  final String label;

  /// The ring is full.
  final VoidCallback onHeld;

  /// A short tap, for example for the sheet with all emergency options.
  final VoidCallback? onTap;

  /// Spoken: what the short tap does.
  final String? tapLabel;

  /// Let go before the ring was full. A good moment to explain.
  final VoidCallback? onReleasedEarly;
  final Duration hold;

  /// Diameter of the filled circle. The ring closes 10 px outside of it.
  final double size;

  /// Red unless given.
  final Color? color;
  final Color? onColor;

  /// Off for the silent SOS: nothing may give it away.
  final bool haptics;
  final Widget? child;

  static const ringSpace = 10.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final color = this.color ?? c.sos;
    return FbHold(
      label: label,
      isEmergency: this.color == null,
      onHeld: onHeld,
      onTap: onTap,
      tapLabel: tapLabel,
      onReleasedEarly: onReleasedEarly,
      hold: hold,
      slack: size,
      haptics: haptics,
      builder: (context, progress, {required isDown}) => ClipOval(
        // Only for the touch: the corners do not belong to the button.
        clipBehavior: Clip.none,
        child: SizedBox.square(
          dimension: size + ringSpace * 2,
          child: AnimatedBuilder(
            animation: progress,
            builder: (context, child) => CustomPaint(
              painter: _RingPainter(
                progress: progress.value,
                color: color,
                width: 4,
              ),
              child: child,
            ),
            child: Center(
              child: AnimatedScale(
                scale: isDown && !context.reduceMotion ? 0.94 : 1,
                duration: FbMotion.fast,
                curve: FbMotion.ease,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: color,
                    shape: BoxShape.circle,
                  ),
                  child: SizedBox.square(
                    dimension: size,
                    child: Center(
                      child:
                          child ??
                          Text(
                            label,
                            textScaler: MediaQuery.textScalerOf(
                              context,
                            ).clamp(maxScaleFactor: 1.2),
                            textAlign: TextAlign.center,
                            style: context.type.label.tinted(
                              onColor ?? c.onSos,
                            ),
                          ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// A wide button that has to be held and fills from the start side meanwhile. It ends
/// something serious, like "Güvendeyim". A short tap does nothing but say so.
class FbHoldBar extends StatefulWidget {
  const FbHoldBar(
    this.label, {
    required this.onHeld,
    this.icon,
    this.hold = const Duration(seconds: 2),
    super.key,
  });

  final String label;

  /// It is full.
  final VoidCallback onHeld;
  final IconData? icon;
  final Duration hold;

  @override
  State<FbHoldBar> createState() => _FbHoldBarState();
}

class _FbHoldBarState extends State<FbHoldBar> {
  static const _hintTime = Duration(seconds: 3);

  /// Runs while the button says "Basılı tut".
  Timer? _hint;

  @override
  void dispose() {
    _hint?.cancel();
    super.dispose();
  }

  void _explain() {
    _hint?.cancel();
    setState(() {
      _hint = Timer(_hintTime, () {
        if (mounted) setState(() => _hint = null);
      });
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;

    Widget face(Color background, Color foreground, {Color? line}) =>
        DecoratedBox(
          decoration: BoxDecoration(
            color: background,
            borderRadius: FbRadius.buttonAll,
            border: line == null ? null : Border.all(color: line),
          ),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: FbSize.button),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                spacing: 8,
                children: [
                  if (widget.icon != null && _hint == null)
                    Icon(widget.icon, color: foreground),
                  Flexible(
                    child: Text(
                      _hint == null ? widget.label : context.l10n.coreHold,
                      textAlign: TextAlign.center,
                      style: context.type.label.tinted(foreground),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );

    return FbHold(
      label: widget.label,
      confirm: (_) => widget.label,
      confirmAction: (l10n) => l10n.coreContinue,
      onHeld: widget.onHeld,
      onReleasedEarly: _explain,
      hold: widget.hold,
      slack: 72,
      builder: (context, progress, {required isDown}) => Stack(
        children: [
          SizedBox(
            width: double.infinity,
            child: face(c.card, c.ink, line: c.line),
          ),
          Positioned.fill(
            child: ClipRect(
              clipper: _FromStart(progress, Directionality.of(context)),
              child: face(c.action, c.onAction),
            ),
          ),
        ],
      ),
    );
  }
}

/// The part of a wide button that is full by now.
class _FromStart extends CustomClipper<Rect> {
  const _FromStart(this.progress, this.direction) : super(reclip: progress);

  final Animation<double> progress;
  final TextDirection direction;

  @override
  Rect getClip(Size size) {
    final width = size.width * progress.value.clamp(0.0, 1.0);
    return Rect.fromLTWH(
      direction == TextDirection.ltr ? 0 : size.width - width,
      0,
      width,
      size.height,
    );
  }

  @override
  bool shouldReclip(_FromStart old) =>
      progress != old.progress || direction != old.direction;
}

/// The press of [FbHoldButton] and [FbHoldBar] for another shape, for example a large
/// tile: the time, the ticks, a finger that may slip, and the way of a screen reader.
///
/// ```dart
/// FbHold(
///   label: l10n.simpleHelp,
///   onHeld: _callForHelp,
///   builder: (context, progress, {required isDown}) => _Tile(progress),
/// )
/// ```
class FbHold extends StatefulWidget {
  const FbHold({
    required this.label,
    required this.onHeld,
    required this.builder,
    this.onTap,
    this.tapLabel,
    this.onReleasedEarly,
    this.hold = const Duration(seconds: 2),
    this.slack = 72,
    this.confirm,
    this.confirmAction,
    this.isEmergency = false,
    this.haptics = true,
    super.key,
  }) : assert(onTap == null || tapLabel != null, 'Describe the short tap');

  /// Spoken name.
  final String label;

  /// Held long enough.
  final VoidCallback onHeld;

  /// A short tap, and what it does in words.
  final VoidCallback? onTap;
  final String? tapLabel;

  /// Let go too early. A good moment to explain.
  final VoidCallback? onReleasedEarly;
  final Duration hold;

  /// How far the finger may move.
  final double slack;

  /// A screen reader cannot hold: a double tap asks this instead. Without own words:
  /// "<label>: start now?" and "Start now".
  final String Function(L10n l10n)? confirm;
  final String Function(L10n l10n)? confirmAction;

  /// The question is about an emergency, so its button is red.
  final bool isEmergency;
  final bool haptics;
  final Widget Function(
    BuildContext context,
    Animation<double> progress, {
    required bool isDown,
  })
  builder;

  @override
  State<FbHold> createState() => _FbHoldState();
}

class _FbHoldState extends State<FbHold> with SingleTickerProviderStateMixin {
  static const _ticks = [0.25, 0.45, 0.6, 0.72, 0.82, 0.9, 0.96];
  static const _tapLimit = Duration(milliseconds: 300);

  late final _progress = AnimationController(vsync: this, duration: widget.hold)
    ..addListener(_tick)
    ..addStatusListener(_onStatus);
  Offset? _start;
  Duration? _startedAt;
  bool _down = false;
  bool _held = false;
  bool _isAsking = false;
  int _nextTick = 0;

  @override
  void didUpdateWidget(FbHold oldWidget) {
    super.didUpdateWidget(oldWidget);
    _progress.duration = widget.hold;
  }

  @override
  void dispose() {
    if (_down) FbUndisturbed.end();
    if (_isAsking) FbUndisturbed.end();
    _progress.dispose();
    super.dispose();
  }

  void _tick() {
    if (!_down || !widget.haptics || _nextTick >= _ticks.length) return;
    if (_progress.value >= _ticks[_nextTick]) {
      _nextTick++;
      HapticFeedback.selectionClick();
    }
  }

  void _onStatus(AnimationStatus status) {
    if (status != AnimationStatus.completed || !_down || _held) return;
    _held = true;
    debugTime('held');
    if (widget.haptics) HapticFeedback.heavyImpact();
    widget.onHeld();
  }

  void _press(PointerDownEvent event) {
    if (_down) return;
    debugTime('finger down');
    setState(() {
      _down = true;
      _held = false;
      _nextTick = 0;
      _start = event.position;
      _startedAt = event.timeStamp;
    });
    FbUndisturbed.begin();
    if (widget.haptics) HapticFeedback.mediumImpact();
    _progress.forward(from: 0);
  }

  void _move(PointerMoveEvent event) {
    if (_down && (event.position - _start!).distance > widget.slack) _release();
  }

  void _lift(PointerEvent event) {
    if (!_down) return;
    final short = event.timeStamp - _startedAt! < _tapLimit;
    final early = !_held;
    _release();
    if (event is! PointerUpEvent || !early) return;
    if (short && widget.onTap != null) {
      widget.onTap!();
    } else {
      widget.onReleasedEarly?.call();
    }
  }

  void _release() {
    setState(() => _down = false);
    FbUndisturbed.end();
    if (_progress.isAnimating || _held) {
      _progress.animateBack(0, duration: FbMotion.fast, curve: FbMotion.ease);
    }
  }

  Future<void> _ask() async {
    if (_isAsking) return;
    _isAsking = true;
    FbUndisturbed.begin();
    final yes = await confirmFb(
      context,
      title:
          widget.confirm?.call(context.l10n) ??
          context.l10n.coreHoldConfirm(action: widget.label),
      action:
          widget.confirmAction?.call(context.l10n) ??
          context.l10n.coreHoldConfirmYes,
      emergency: widget.isEmergency,
    );
    if (!mounted) return;
    _isAsking = false;
    FbUndisturbed.end();
    if (yes) widget.onHeld();
  }

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    button: true,
    label: widget.label,
    hint: context.l10n.coreHoldHint(n: widget.hold.inSeconds),
    onTap: () => unawaited(_ask()),
    customSemanticsActions: {
      if (widget.onTap != null)
        CustomSemanticsAction(label: widget.tapLabel!): widget.onTap!,
    },
    excludeSemantics: true,
    child: RawGestureDetector(
      behavior: HitTestBehavior.deferToChild,
      gestures: {
        _HoldRecognizer: GestureRecognizerFactoryWithHandlers<_HoldRecognizer>(
          _HoldRecognizer.new,
          (r) => r
            ..onPress = _press
            ..onMove = _move
            ..onLift = _lift,
        ),
      },
      child: widget.builder(context, _progress, isDown: _down),
    ),
  );
}

class _RingPainter extends CustomPainter {
  const _RingPainter({
    required this.progress,
    required this.color,
    required this.width,
  });

  final double progress;
  final Color color;
  final double width;

  /// The ring belongs to the button, also where nothing is drawn yet.
  @override
  bool? hitTest(Offset position) => true;

  @override
  void paint(Canvas canvas, Size size) {
    if (progress == 0) return;
    final rect = (Offset.zero & size).deflate(width / 2);
    final appear = (progress * 12).clamp(0.0, 1.0);
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = width
      ..strokeCap = StrokeCap.round;
    canvas
      ..drawOval(rect, paint..color = color.withValues(alpha: 0.2 * appear))
      // Clockwise in every language, like a clock.
      ..drawArc(
        rect,
        -math.pi / 2,
        2 * math.pi * progress,
        false,
        paint..color = color,
      );
  }

  @override
  bool shouldRepaint(_RingPainter old) =>
      progress != old.progress || color != old.color;
}

/// Takes the finger at once, so that no list or sheet below can claim it.
class _HoldRecognizer extends OneSequenceGestureRecognizer {
  void Function(PointerDownEvent)? onPress;
  void Function(PointerMoveEvent)? onMove;
  void Function(PointerEvent)? onLift;

  @override
  void addAllowedPointer(PointerDownEvent event) {
    super.addAllowedPointer(event);
    resolve(GestureDisposition.accepted);
    onPress?.call(event);
  }

  @override
  void handleEvent(PointerEvent event) {
    if (event is PointerMoveEvent) onMove?.call(event);
    if (event is PointerUpEvent || event is PointerCancelEvent) {
      onLift?.call(event);
      stopTrackingPointer(event.pointer);
    }
  }

  @override
  void didStopTrackingLastPointer(int pointer) {}

  @override
  String get debugDescription => 'hold';
}
