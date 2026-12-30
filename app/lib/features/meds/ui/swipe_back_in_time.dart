import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';

/// Weeks side by side: pulling moves on to the one before or after, as with the pages
/// of a calendar. The same is there for screen readers as two actions.
class SwipeBackInTime extends StatefulWidget {
  const SwipeBackInTime({
    required this.earlierLabel,
    required this.laterLabel,
    required this.onEarlier,
    required this.onLater,
    required this.child,
    super.key,
  });

  final String earlierLabel;
  final String laterLabel;

  /// Null when there is nothing.
  final VoidCallback? onEarlier;
  final VoidCallback? onLater;
  final Widget child;

  @override
  State<SwipeBackInTime> createState() => _SwipeBackInTimeState();
}

class _SwipeBackInTimeState extends State<SwipeBackInTime>
    with SingleTickerProviderStateMixin {
  /// How far the page is pulled aside, in widths of the page. Above zero what is
  /// earlier comes in.
  late final _pull = AnimationController.unbounded(vsync: this);

  @override
  void dispose() {
    _pull.dispose();
    super.dispose();
  }

  /// In Arabic the days run the other way, and so do the weeks.
  double get _direction =>
      Directionality.of(context) == TextDirection.ltr ? 1 : -1;

  VoidCallback? _next(double pull) =>
      pull > 0 ? widget.onEarlier : widget.onLater;

  void _onUpdate(DragUpdateDetails details) {
    final moved = _direction * details.primaryDelta! / context.size!.width;
    final pull = _pull.value + moved;
    // Where there is nothing it moves only a little.
    _pull.value = _next(pull) == null ? _pull.value + moved * 0.2 : pull;
  }

  Future<void> _onEnd(DragEndDetails details) async {
    final speed = _direction * details.primaryVelocity! / context.size!.width;
    final pull = _pull.value;
    final next = _next(pull);
    final isFar = pull.abs() > 0.3 || speed * pull.sign > 1;
    if (next == null || !isFar) return _slide(0);
    if (context.reduceMotion) {
      _pull.value = 0;
      return next();
    }
    await _slide(pull.sign);
    if (!mounted) return;
    next();
    _pull.value = -pull.sign;
    await _slide(0);
  }

  Future<void> _slide(double to) => context.reduceMotion
      ? Future.sync(() => _pull.value = to)
      : _pull.animateTo(to, duration: FbMotion.fast, curve: FbMotion.ease);

  @override
  Widget build(BuildContext context) => Semantics(
    customSemanticsActions: {
      CustomSemanticsAction(label: widget.earlierLabel): ?widget.onEarlier,
      CustomSemanticsAction(label: widget.laterLabel): ?widget.onLater,
    },
    child: GestureDetector(
      behavior: HitTestBehavior.translucent,
      onHorizontalDragUpdate: _onUpdate,
      onHorizontalDragEnd: (details) => unawaited(_onEnd(details)),
      onHorizontalDragCancel: () => unawaited(_slide(0)),
      child: ClipRect(
        child: AnimatedBuilder(
          animation: _pull,
          builder: (_, child) => FractionalTranslation(
            translation: Offset(_direction * _pull.value, 0),
            child: child,
          ),
          child: widget.child,
        ),
      ),
    ),
  );
}
