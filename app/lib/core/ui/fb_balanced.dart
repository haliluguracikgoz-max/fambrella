import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

/// Breaks a title into lines of about the same length, so that no word stands alone.
class FbBalanced extends SingleChildRenderObjectWidget {
  const FbBalanced({required Widget super.child, super.key});

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderBalanced();
}

class _RenderBalanced extends RenderProxyBox {
  /// The smallest width that needs no more lines than [most].
  double _balance(RenderBox child, double most) {
    if (!most.isFinite || child.getMaxIntrinsicWidth(double.infinity) <= most) {
      return most;
    }
    final height = child.getMinIntrinsicHeight(most);
    var (least, enough) = (most / 2, most);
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

  BoxConstraints _inner(RenderBox child, BoxConstraints constraints) =>
      BoxConstraints(maxWidth: _balance(child, constraints.maxWidth));

  @override
  Size computeDryLayout(BoxConstraints constraints) =>
      constraints.constrain(switch (child) {
        final child? => child.getDryLayout(_inner(child, constraints)),
        null => Size.zero,
      });

  @override
  void performLayout() {
    if (child case final child?) {
      child.layout(_inner(child, constraints), parentUsesSize: true);
      size = constraints.constrain(child.size);
    } else {
      size = constraints.smallest;
    }
  }
}
