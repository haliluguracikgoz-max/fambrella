import 'dart:math' as math;

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:fambrella/core/ui/fb_page.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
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
class FbAlertPage extends StatelessWidget {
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
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final (fill, ink) = switch (tone) {
      FbAlertTone.danger => (c.sos, c.onSos),
      FbAlertTone.question => (c.sun, c.onSun),
    };
    return FbPanelPage(
      fill: fill,
      ink: ink,
      breathes: true,
      actions: actions,
      child: Column(
        children: [
          if (top != null) ...[top!, const SizedBox(height: 28)],
          FbTitle(title, style: t.display.tinted(ink), centered: true),
          if (line case final line?) ...[
            const SizedBox(height: 8),
            FbWholeWords(
              balanced: true,
              child: Text(
                line,
                textAlign: TextAlign.center,
                style: t.heading
                    .copyWith(fontWeight: FontWeight.w500)
                    .tabular
                    .tinted(ink),
              ),
            ),
          ],
          if (below != null) ...[const SizedBox(height: 20), below!],
        ],
      ),
    );
  }
}

/// The surface of an [FbAlertPage], for a page that says something else on it.
class FbPanelPage extends StatefulWidget {
  const FbPanelPage({
    required this.fill,
    required this.ink,
    required this.child,
    required this.actions,
    this.bar,
    this.breathes = false,
    super.key,
  });

  /// The colour of the panel, and of the words on it.
  final Color fill;
  final Color ink;

  /// What stands on the panel. Nobody scrolls here: what does not fit gets a little
  /// smaller.
  final Widget child;

  /// `FbButton`s with `tall: true`, the likely answer first.
  final List<Widget> actions;

  /// At the top of the panel, for a page one may leave.
  final Widget? bar;

  /// The arch moves a little: something waits for an answer.
  final bool breathes;

  @override
  State<FbPanelPage> createState() => _FbPanelPageState();
}

class _FbPanelPageState extends State<FbPanelPage>
    with SingleTickerProviderStateMixin {
  /// Slower than once a second.
  late final _breath = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1600),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _breathe();
  }

  @override
  void didUpdateWidget(FbPanelPage old) {
    super.didUpdateWidget(old);
    _breathe();
  }

  void _breathe() {
    if (context.reduceMotion || !widget.breathes) {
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
    final FbPanelPage(:fill, :ink, :bar) = widget;
    final safe = MediaQuery.paddingOf(context);
    // Longer when there is only one answer below it, and where the words are large.
    final share = widget.actions.length > 1 && context.textScale <= 1.3
        ? 0.55
        : 0.65;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: fbSystemBars(context, darkBehind: ink.computeLuminance() > 0.5),
      // Not only for its colour: a line at the bottom looks for the page in front.
      child: Scaffold(
        backgroundColor: context.colors.ground,
        body: LayoutBuilder(
          builder: (context, space) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: Align(
                  alignment: Alignment.topCenter,
                  child: SizedBox(
                    height:
                        space.maxHeight * share +
                        _Arch.depthFor(space.maxWidth),
                    width: double.infinity,
                    child: CustomPaint(
                      painter: _Arch(_breath, fill),
                      child: DefaultTextStyle(
                        style: context.type.body.tinted(ink),
                        textAlign: TextAlign.center,
                        child: IconTheme.merge(
                          data: IconThemeData(color: ink),
                          child: Column(
                            children: [
                              SizedBox(height: safe.top),
                              ?bar,
                              Expanded(
                                child: Padding(
                                  padding: EdgeInsets.fromLTRB(
                                    28,
                                    12,
                                    28,
                                    _Arch.depthFor(space.maxWidth) + 12,
                                  ),
                                  child: Center(
                                    child: _Fitted(child: widget.child),
                                  ),
                                ),
                              ),
                            ],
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

/// Draws the child smaller when it is higher than the panel. It then gets wider lines in
/// return, so that large text loses as little of its size as possible.
class _Fitted extends SingleChildRenderObjectWidget {
  const _Fitted({required Widget super.child});

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderFitted();
}

class _RenderFitted extends RenderProxyBox {
  double _scale = 1;
  Matrix4 get _transform => Matrix4.diagonal3Values(_scale, _scale, 1);

  /// Lays the child out so that it is as wide as the panel when drawn in [scale], and
  /// says how high it then is.
  double _heightIn(double scale) {
    child!.layout(
      BoxConstraints.tightFor(width: constraints.maxWidth / scale),
      parentUsesSize: true,
    );
    return child!.size.height * scale;
  }

  @override
  void performLayout() {
    final room = constraints.maxHeight;
    _scale = 1;
    if (_heightIn(1) > room) {
      var (low, high) = (0.1, 1.0);
      while (high - low > 0.01) {
        final middle = (low + high) / 2;
        if (_heightIn(middle) > room) {
          high = middle;
        } else {
          low = middle;
        }
      }
      _scale = low;
      _heightIn(low);
    }
    size = constraints.constrain(child!.size * _scale);
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    if (_scale == 1) {
      layer = null;
      super.paint(context, offset);
    } else {
      layer = context.pushTransform(
        needsCompositing,
        offset,
        _transform,
        super.paint,
        oldLayer: layer as TransformLayer?,
      );
    }
  }

  @override
  void applyPaintTransform(RenderObject child, Matrix4 transform) =>
      transform.multiply(_transform);

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) =>
      result.addWithPaintTransform(
        transform: _transform,
        position: position,
        hitTest: (result, position) =>
            super.hitTestChildren(result, position: position),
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
