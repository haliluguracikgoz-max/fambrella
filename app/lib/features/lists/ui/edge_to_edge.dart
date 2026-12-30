import 'package:fambrella/modules/modules.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

/// Lets the bottom of a page run to the edges of the screen although the page keeps a
/// margin there, so that a line of chips can be scrolled through it. The margins feel
/// the finger, too.
///
/// Has to be the very first widget inside the margins.
class EdgeToEdge extends SingleChildRenderObjectWidget {
  const EdgeToEdge({required super.child, super.key});

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderEdgeToEdge();
}

class _RenderEdgeToEdge extends RenderShiftedBox {
  _RenderEdgeToEdge() : super(null);

  @override
  void performLayout() {
    final child = this.child!
      ..layout(
        BoxConstraints.tightFor(
          width: constraints.maxWidth + 2 * FbSpace.margin,
        ),
        parentUsesSize: true,
      );
    (child.parentData! as BoxParentData).offset = const Offset(
      -FbSpace.margin,
      0,
    );
    size = constraints.constrain(Size(constraints.maxWidth, child.size.height));
  }

  @override
  bool hitTest(BoxHitTestResult result, {required Offset position}) =>
      hitTestChildren(result, position: position);
}
