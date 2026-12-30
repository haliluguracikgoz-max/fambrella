import 'dart:math' as math;

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:fambrella/core/ui/fb_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// There is no third kind.
enum FbAlertTone {
  /// Red: somebody is in danger.
  danger,

  /// Yellow: somebody asks for you.
  question,
}

/// One panel of the umbrella as wide as the phone, the answers below its arch.
/// Everything else on the screen is empty. The alert over the lock screen looks the
/// same; it is drawn by the native side.
class FbAlertPage extends StatefulWidget {
  const FbAlertPage({
    required this.tone,
    required this.title,
    required this.actions,
    this.top,
    this.line,
    this.below,
    super.key,
  });

  final FbAlertTone tone;

  /// Above the title: an [FbAlertFace], a ring that empties, a number.
  final Widget? top;

  /// The answer, not the name of the page: "Zeynep yardım istiyor".
  final String title;

  /// One line below: "Evden 1,2 km · Şimdi".
  final String? line;

  /// Below the line, for example who will be told.
  final Widget? below;

  /// `FbButton`s with `tall: true`, the likely answer first.
  final List<Widget> actions;

  @override
  State<FbAlertPage> createState() => _FbAlertPageState();
}

class _FbAlertPageState extends State<FbAlertPage>
    with SingleTickerProviderStateMixin {
  /// Slower than once a second.
  late final _breath = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1600),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (context.reduceMotion) {
      _breath
        ..stop()
        ..value = 0;
    } else if (!_breath.isAnimating) {
      _breath.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _breath.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final (fill, ink) = switch (widget.tone) {
      FbAlertTone.danger => (c.sos, c.onSos),
      FbAlertTone.question => (c.sun, c.onSun),
    };
    final safe = MediaQuery.paddingOf(context);
    final line = widget.line;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: fbSystemBars(context, darkBehind: ink.computeLuminance() > 0.5),
      child: Material(
        color: c.ground,
        child: LayoutBuilder(
          builder: (context, space) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: Align(
                  alignment: Alignment.topCenter,
                  child: SizedBox(
                    // Longer when there is only one answer below it.
                    height:
                        space.maxHeight *
                            (widget.actions.length > 1 ? 0.55 : 0.65) +
                        _Arch.depthFor(space.maxWidth),
                    width: double.infinity,
                    child: CustomPaint(
                      painter: _Arch(_breath, fill),
                      child: Padding(
                        padding: EdgeInsets.fromLTRB(
                          28,
                          safe.top + 12,
                          28,
                          _Arch.depthFor(space.maxWidth) + 12,
                        ),
                        // Nobody scrolls in an emergency: what does not fit gets a
                        // little smaller.
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: SizedBox(
                            width: space.maxWidth - 56,
                            child: DefaultTextStyle(
                              style: t.body.tinted(ink),
                              textAlign: TextAlign.center,
                              child: IconTheme.merge(
                                data: IconThemeData(color: ink),
                                child: Column(
                                  children: [
                                    if (widget.top != null) ...[
                                      widget.top!,
                                      const SizedBox(height: 28),
                                    ],
                                    Semantics(
                                      header: true,
                                      child: FbBalancedText(
                                        widget.title,
                                        style: t.display.tinted(ink),
                                      ),
                                    ),
                                    if (line != null) ...[
                                      const SizedBox(height: 8),
                                      FbBalancedText(
                                        line,
                                        style: t.heading
                                            .copyWith(
                                              fontWeight: FontWeight.w500,
                                            )
                                            .tabular
                                            .tinted(ink),
                                      ),
                                    ],
                                    if (widget.below != null) ...[
                                      const SizedBox(height: 20),
                                      widget.below!,
                                    ],
                                  ],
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
              Padding(
                padding: EdgeInsets.fromLTRB(
                  20,
                  12,
                  20,
                  math.max(36, safe.bottom + 12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 12,
                  children: widget.actions,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The person an [FbAlertPage] is about, with a ring in the colour of its words.
class FbAlertFace extends StatelessWidget {
  const FbAlertFace({
    required this.name,
    required this.colorIndex,
    this.photoUrl,
    this.size = 112,
    super.key,
  });

  final String name;
  final int colorIndex;
  final String? photoUrl;
  final double size;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(4),
    child: DecoratedBox(
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(
          color: IconTheme.of(context).color!,
          width: size < 80 ? 3 : 4,
          strokeAlign: BorderSide.strokeAlignOutside,
        ),
      ),
      child: FbAvatar(
        name: name,
        colorIndex: colorIndex,
        photoUrl: photoUrl,
        size: size,
      ),
    ),
  );
}

/// Text in the middle whose lines are about equally long.
class FbBalancedText extends StatelessWidget {
  const FbBalancedText(this.text, {this.style, super.key});

  final String text;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, space) {
      final resolved = DefaultTextStyle.of(context).style.merge(style);
      final painter = TextPainter(
        text: TextSpan(text: text, style: resolved),
        textDirection: Directionality.of(context),
        textScaler: MediaQuery.textScalerOf(context),
        locale: Localizations.maybeLocaleOf(context),
      )..layout(maxWidth: space.maxWidth);
      final lines = painter.computeLineMetrics().length;
      var width = space.maxWidth;
      if (lines > 1) {
        // The narrowest box in which the text still takes the same number of lines.
        var (low, high) = (space.maxWidth / 2, space.maxWidth);
        while (high - low > 4) {
          final middle = (low + high) / 2;
          painter.layout(maxWidth: middle);
          final fits =
              painter.computeLineMetrics().length <= lines &&
              painter.minIntrinsicWidth <= middle;
          if (fits) {
            high = middle;
          } else {
            low = middle;
          }
        }
        width = high;
      }
      painter.dispose();
      return Center(
        heightFactor: 1,
        child: SizedBox(
          width: width,
          child: Text(text, textAlign: TextAlign.center, style: resolved),
        ),
      );
    },
  );
}

/// The panel: straight sides, an arch below whose tips stand at the edges.
class _Arch extends CustomPainter {
  const _Arch(this.breath, this.color) : super(repaint: breath);

  final Animation<double> breath;
  final Color color;

  static double depthFor(double width) => 44 * (width / 360).clamp(1, 1.5);

  @override
  void paint(Canvas canvas, Size size) {
    // The arch breathes, the tips stay where they are.
    final depth =
        depthFor(size.width) - 5 * Curves.easeInOut.transform(breath.value);
    final half = size.width / 2;
    final radius = (half * half + depth * depth) / (2 * depth);
    canvas.drawPath(
      Path()
        ..lineTo(size.width, 0)
        ..lineTo(size.width, size.height)
        ..arcToPoint(
          Offset(0, size.height),
          radius: Radius.circular(radius),
          clockwise: false,
        )
        ..close(),
      Paint()..color = color,
    );
  }

  @override
  bool shouldRepaint(_Arch old) => color != old.color;
}
