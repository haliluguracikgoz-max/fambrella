import 'dart:math' as math;

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

/// The words at the top of a page, a sheet or a message. They wrap as often as they need;
/// a word that is wider than the line makes all of them smaller, none is ever broken.
class FbTitle extends StatelessWidget {
  const FbTitle(this.text, {this.style, this.centered = false, super.key});

  final String text;

  /// `type.title` unless given.
  final TextStyle? style;
  final bool centered;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Align(
      alignment: centered ? Alignment.topCenter : AlignmentDirectional.topStart,
      heightFactor: 1,
      child: FbWholeWords(
        balanced: true,
        child: Text(
          text,
          style: style ?? context.type.title,
          textAlign: centered ? TextAlign.center : TextAlign.start,
        ),
      ),
    ),
  );
}

/// Draws the `Text` inside smaller when its longest word is wider than the line. Every
/// other text only wraps.
class FbWholeWords extends SingleChildRenderObjectWidget {
  const FbWholeWords({
    required Widget super.child,
    this.balanced = false,
    super.key,
  });

  /// Makes the lines about equally long, so that no single word is left for the last one.
  /// The box then is only as wide as they are.
  final bool balanced;

  @override
  RenderObject createRenderObject(BuildContext context) =>
      _RenderWholeWords(balanced: balanced);

  @override
  void updateRenderObject(BuildContext context, RenderObject renderObject) =>
      (renderObject as _RenderWholeWords).balanced = balanced;
}

class _RenderWholeWords extends RenderProxyBox {
  _RenderWholeWords({required bool balanced}) : _balanced = balanced;

  bool _balanced;
  set balanced(bool value) {
    if (value == _balanced) return;
    _balanced = value;
    markNeedsLayout();
  }

  double _scale = 1;

  Matrix4 get _transform =>
      Matrix4.translationValues(_left, 0, 0)
        ..multiply(Matrix4.diagonal3Values(_scale, _scale, 1));

  /// Where the words begin when the parent wants more room than they need. Not a matter of
  /// layout: a text that is to stand in the middle from now on is only painted again.
  double get _left {
    final room = size.width - child!.size.width * _scale;
    RenderObject? words = child;
    while (words is RenderProxyBox) {
      words = words.child;
    }
    if (room <= 0 || words is! RenderParagraph) return 0;
    final isRtl = words.textDirection == TextDirection.rtl;
    return switch (words.textAlign) {
      TextAlign.center => room / 2,
      TextAlign.left => 0,
      TextAlign.right => room,
      TextAlign.start || TextAlign.justify => isRtl ? room : 0,
      TextAlign.end => isRtl ? 0 : room,
    };
  }

  /// How wide the child may be on a line of [width], and by how much it then has to
  /// shrink.
  ({double width, double scale}) _fit(double width) {
    if (!width.isFinite || width <= 0) return (width: width, scale: 1);
    final longest = child!.getMinIntrinsicWidth(double.infinity).ceilToDouble();
    final scale = longest > width ? width / longest : 1.0;
    final widest = math.max(width, longest);
    final isOneLine = child!.getMaxIntrinsicWidth(double.infinity) <= widest;
    if (!_balanced || isOneLine) return (width: widest, scale: scale);
    // The narrowest box in which the words take as many lines as in the widest.
    final height = child!.getMaxIntrinsicHeight(widest);
    var (low, high) = (longest, widest);
    while (high - low > 2) {
      final middle = (low + high) / 2;
      if (child!.getMaxIntrinsicHeight(middle) > height) {
        low = middle;
      } else {
        high = middle;
      }
    }
    return (width: high, scale: scale);
  }

  BoxConstraints _inside(
    BoxConstraints constraints,
    ({double width, double scale}) fit,
  ) => BoxConstraints(
    minWidth: math.min(constraints.minWidth / fit.scale, fit.width),
    maxWidth: fit.width,
    minHeight: constraints.minHeight / fit.scale,
    maxHeight: constraints.maxHeight / fit.scale,
  );

  @override
  void performLayout() {
    final fit = _fit(constraints.maxWidth);
    _scale = fit.scale;
    child!.layout(_inside(constraints, fit), parentUsesSize: true);
    size = constraints.constrain(child!.size * _scale);
  }

  @override
  Size computeDryLayout(BoxConstraints constraints) {
    final fit = _fit(constraints.maxWidth);
    return constraints.constrain(
      child!.getDryLayout(_inside(constraints, fit)) * fit.scale,
    );
  }

  double _heightOn(double width) {
    final fit = _fit(width);
    return child!.getMaxIntrinsicHeight(fit.width) * fit.scale;
  }

  @override
  double computeMinIntrinsicHeight(double width) => _heightOn(width);

  @override
  double computeMaxIntrinsicHeight(double width) => _heightOn(width);

  @override
  double? computeDryBaseline(
    BoxConstraints constraints,
    TextBaseline baseline,
  ) {
    final fit = _fit(constraints.maxWidth);
    final distance = child!.getDryBaseline(_inside(constraints, fit), baseline);
    return distance == null ? null : distance * fit.scale;
  }

  @override
  double? computeDistanceToActualBaseline(TextBaseline baseline) {
    final distance = child!.getDistanceToActualBaseline(baseline);
    return distance == null ? null : distance * _scale;
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    if (_scale == 1) {
      layer = null;
      super.paint(context, offset.translate(_left, 0));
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
