import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/material.dart';

/// Something that scrolls above buttons that stay: its last bit fades while there is more
/// behind them.
class FbFadingEnd extends StatefulWidget {
  const FbFadingEnd({
    required this.child,
    this.color,
    this.isOn = true,
    super.key,
  });

  /// Scrolls from top to bottom.
  final Widget child;

  /// What lies behind it, `ground` unless given.
  final Color? color;

  /// False while there are no buttons below it.
  final bool isOn;

  @override
  State<FbFadingEnd> createState() => _FbFadingEndState();
}

class _FbFadingEndState extends State<FbFadingEnd> {
  final _more = ValueNotifier(false);

  static const _height = 24.0;

  @override
  void dispose() {
    _more.dispose();
    super.dispose();
  }

  bool _look(ScrollMetrics metrics, int depth) {
    if (depth == 0 && metrics.axis == Axis.vertical) {
      _more.value = metrics.extentAfter > 1;
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final color = widget.color ?? context.colors.ground;
    return NotificationListener<ScrollMetricsNotification>(
      onNotification: (n) => _look(n.metrics, n.depth),
      child: NotificationListener<ScrollUpdateNotification>(
        onNotification: (n) => _look(n.metrics, n.depth),
        child: Stack(
          fit: StackFit.passthrough,
          children: [
            widget.child,
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              height: _height,
              child: IgnorePointer(
                child: ValueListenableBuilder(
                  valueListenable: _more,
                  builder: (context, more, child) => AnimatedOpacity(
                    opacity: more && widget.isOn ? 1 : 0,
                    duration: FbMotion.fast,
                    child: child,
                  ),
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [color.withValues(alpha: 0), color],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
