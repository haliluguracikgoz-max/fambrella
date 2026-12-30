import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_sheet.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';

/// Starts something serious only when it is held: a ring closes, the phone ticks
/// faster and faster, letting go early cancels.
///
/// The finger may move a little, scrolling never steals it. A screen reader cannot
/// hold, so there a double tap asks once and then starts.
class FbHoldButton extends StatefulWidget {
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
  State<FbHoldButton> createState() => _FbHoldButtonState();
}

class _FbHoldButtonState extends State<FbHoldButton>
    with SingleTickerProviderStateMixin {
  static const _ticks = [0.25, 0.45, 0.6, 0.72, 0.82, 0.9, 0.96];
  static const _tapLimit = Duration(milliseconds: 300);

  late final _ring = AnimationController(vsync: this, duration: widget.hold)
    ..addListener(_tick)
    ..addStatusListener(_onStatus);
  Offset? _start;
  Duration? _startedAt;
  bool _down = false;
  bool _held = false;
  int _nextTick = 0;

  @override
  void didUpdateWidget(FbHoldButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    _ring.duration = widget.hold;
  }

  @override
  void dispose() {
    _ring.dispose();
    super.dispose();
  }

  void _tick() {
    if (!_down || !widget.haptics || _nextTick >= _ticks.length) return;
    if (_ring.value >= _ticks[_nextTick]) {
      _nextTick++;
      HapticFeedback.selectionClick();
    }
  }

  void _onStatus(AnimationStatus status) {
    if (status != AnimationStatus.completed || !_down || _held) return;
    _held = true;
    if (widget.haptics) HapticFeedback.heavyImpact();
    widget.onHeld();
  }

  void _press(PointerDownEvent event) {
    if (_down) return;
    setState(() {
      _down = true;
      _held = false;
      _nextTick = 0;
      _start = event.position;
      _startedAt = event.timeStamp;
    });
    if (widget.haptics) HapticFeedback.mediumImpact();
    _ring.forward(from: 0);
  }

  void _move(PointerMoveEvent event) {
    if (_down && (event.position - _start!).distance > widget.size) _release();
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
    if (_ring.isAnimating || _held) {
      _ring.animateBack(0, duration: FbMotion.fast, curve: FbMotion.ease);
    }
  }

  Future<void> _ask() async {
    final yes = await confirmFb(
      context,
      title: context.l10n.coreHoldConfirm(action: widget.label),
      action: context.l10n.coreHoldConfirmYes,
      emergency: widget.color == null,
    );
    if (yes && mounted) widget.onHeld();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final color = widget.color ?? c.sos;
    final onColor = widget.onColor ?? c.onSos;
    final outer = widget.size + FbHoldButton.ringSpace * 2;

    return Semantics(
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
        behavior: HitTestBehavior.opaque,
        gestures: {
          _HoldRecognizer:
              GestureRecognizerFactoryWithHandlers<_HoldRecognizer>(
                _HoldRecognizer.new,
                (r) => r
                  ..onPress = _press
                  ..onMove = _move
                  ..onLift = _lift,
              ),
        },
        child: SizedBox.square(
          dimension: outer,
          child: AnimatedBuilder(
            animation: _ring,
            builder: (context, child) => CustomPaint(
              painter: _RingPainter(
                progress: _ring.value,
                color: color,
                width: 4,
              ),
              child: child,
            ),
            child: Center(
              child: AnimatedScale(
                scale: _down && !context.reduceMotion ? 0.94 : 1,
                duration: FbMotion.fast,
                curve: FbMotion.ease,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: color,
                    shape: BoxShape.circle,
                  ),
                  child: SizedBox.square(
                    dimension: widget.size,
                    child: Center(
                      child:
                          widget.child ??
                          Text(
                            widget.label,
                            textScaler: MediaQuery.textScalerOf(
                              context,
                            ).clamp(maxScaleFactor: 1.2),
                            textAlign: TextAlign.center,
                            style: context.type.label.tinted(onColor),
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

class _RingPainter extends CustomPainter {
  const _RingPainter({
    required this.progress,
    required this.color,
    required this.width,
  });

  final double progress;
  final Color color;
  final double width;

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
