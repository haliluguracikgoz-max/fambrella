import 'dart:math' as math;

import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

/// For titles: breaks them into lines of about the same length, so that no word stands
/// alone. When one word is wider than the phone, in very large text, the whole title
/// becomes a little smaller instead of breaking inside the word.
class FbBalanced extends SingleChildRenderObjectWidget {
  const FbBalanced({required Widget super.child, super.key});

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderBalanced();
}

class _RenderBalanced extends RenderProxyBox {
  double _scale = 1;

  /// How [child] is laid out in a space of [most], and how much smaller it is painted.
  (BoxConstraints, double) _fit(RenderBox child, double most) {
    if (!most.isFinite || most <= 0) return (const BoxConstraints(), 1);
    final word = child.getMinIntrinsicWidth(double.infinity);
    final width = math.max(most, word.ceilToDouble());
    final balanced = _balance(child, width, word.ceilToDouble());
    return (BoxConstraints(maxWidth: balanced), most / width);
  }

  /// The smallest width that needs no more lines than [most] and breaks no [word].
  double _balance(RenderBox child, double most, double word) {
    if (child.getMaxIntrinsicWidth(double.infinity) <= most) return most;
    final height = child.getMinIntrinsicHeight(most);
    var (least, enough) = (math.max(most / 2, word - 1), most);
    while (enough - least > 2) {
      final middle = (least + enough) / 2;
      if (child.getMinIntrinsicHeight(middle) > height) {
        least = middle;
      } else {
        enough = middle;
      }
    }
    return enough;
  }

  @override
  Size computeDryLayout(BoxConstraints constraints) {
    final child = this.child;
    if (child == null) return constraints.smallest;
    final (inner, scale) = _fit(child, constraints.maxWidth);
    return constraints.constrain(child.getDryLayout(inner) * scale);
  }

  @override
  void performLayout() {
    final child = this.child;
    if (child == null) {
      size = constraints.smallest;
      return;
    }
    final (inner, scale) = _fit(child, constraints.maxWidth);
    child.layout(inner, parentUsesSize: true);
    _scale = scale;
    size = constraints.constrain(child.size * scale);
  }

  /// In a language that is written from the right the words keep to the right.
  Matrix4 get _transform => Matrix4.diagonal3Values(_scale, _scale, 1);

  @override
  void applyPaintTransform(RenderObject child, Matrix4 transform) {
    if (_scale != 1) transform.multiply(_transform);
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    if (_scale == 1) return super.paint(context, offset);
    layer = context.pushTransform(
      needsCompositing,
      offset,
      _transform,
      super.paint,
      oldLayer: layer as TransformLayer?,
    );
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) =>
      result.addWithPaintTransform(
        transform: _transform,
        position: position,
        hitTest: (result, position) =>
            super.hitTestChildren(result, position: position),
      );
}
