import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

/// Fails when something on the screen says that it can be tapped or held, but does not
/// get the finger. No picture shows that: what is drawn outside the box of its parent
/// looks right and never feels a touch.
///
/// Runs after every picture. Nothing is really tapped.
void expectTouchable(WidgetTester tester) {
  final screen =
      Offset.zero & (tester.view.physicalSize / tester.view.devicePixelRatio);
  final found = <RenderBox>[];
  for (final view in tester.binding.renderViews) {
    _collect(view, found);
  }
  final problems = [for (final box in found) ?_problemOf(tester, box, screen)];
  if (problems.isEmpty) return;
  fail(
    'Not everything on the screen feels the finger.\n\n${problems.join('\n')}',
  );
}

/// Adds everything inside [object] that says it can be touched, except what lies behind
/// a dialog or a sheet. The answer: whether [object] blocks what was painted before it.
bool _collect(RenderObject object, List<RenderBox> found) {
  if (object is RenderIgnorePointer && object.ignoring ||
      object is RenderAbsorbPointer && object.absorbing) {
    return false;
  }
  if (_isBarrier(object)) return true;
  var blocks = object is RenderBlockSemantics && object.blocking;
  final inside = <RenderBox>[];
  object.visitChildrenForSemantics((child) {
    final more = <RenderBox>[];
    if (_collect(child, more)) {
      blocks = true;
      inside.clear();
    }
    inside.addAll(more);
  });
  if (object is RenderBox && _saysTouch(object)) found.add(object);
  found.addAll(inside);
  return blocks;
}

/// The grey behind a dialog. It closes the dialog, but may be covered by it.
bool _isBarrier(RenderObject object) =>
    object is RenderBlockSemantics &&
    object.blocking &&
    switch (object.debugCreator) {
      DebugCreator(:final element) =>
        element.findAncestorWidgetOfExactType<ModalBarrier>() != null,
      _ => false,
    };

bool _saysTouch(RenderBox box) => switch (box) {
  RenderSemanticsGestureHandler(:final onTap, :final onLongPress) =>
    onTap != null || onLongPress != null,
  SemanticsAnnotationsMixin(:final properties) =>
    properties.onTap != null || properties.onLongPress != null,
  RenderEditable() => true,
  _ => false,
};

/// The middle first, then points around it that also lie inside a circle.
const _points = [
  Offset.zero,
  Offset(0, -0.35),
  Offset(0, 0.35),
  Offset(0, -0.2),
  Offset(0, 0.2),
  Offset(0, -0.1),
  Offset(0, 0.1),
  Offset(-0.35, 0),
  Offset(0.35, 0),
];

String? _problemOf(WidgetTester tester, RenderBox box, Rect screen) {
  final area = MatrixUtils.transformRect(
    box.getTransformTo(null),
    box.semanticBounds,
  );
  final visible = _visiblePartOf(box, area.intersect(screen));
  // Scrolled away.
  if (visible.width < 8 || visible.height < 8) return null;

  RenderObject? cover;
  var isReached = false;
  final isNoToast = !_isInToast(box);
  for (final point in _points) {
    final at = visible.center.translate(
      point.dx * visible.width,
      point.dy * visible.height,
    );
    if (!_isInDisc(at, area)) continue;
    final path = tester.hitTestOnBinding(at).path;
    if (_reaches(path, box)) {
      isReached = true;
      continue;
    }
    final front = path.map((e) => e.target).whereType<RenderObject>().first;
    // It goes away by itself.
    if (isNoToast && _isInToast(front)) return null;
    if (_covers(front, box)) {
      cover ??= front;
      continue;
    }
    return '${_describe(box, area)}\n'
        '  does not feel the finger at ${_round(at.dx)}, ${_round(at.dy)}'
        '${point == Offset.zero ? ', its middle' : ''}. It reaches\n'
        '  ${_creatorOf(front)}\n';
  }
  // Without a cover only the corners of the box are in sight.
  if (isReached || cover == null) return null;
  return '${_describe(box, area)}\n'
      '  is covered everywhere by\n'
      '  ${_creatorOf(cover)}\n';
}

/// Whether a disc that fills [area] would feel a finger at [point]. When a page shows
/// only a strip of a round button, the ends of the strip lie outside of it.
bool _isInDisc(Offset point, Rect area) {
  final off = point - area.center;
  return Offset(off.dx / area.width, off.dy / area.height).distance <= 0.45;
}

bool _isInToast(RenderObject object) => switch (object.debugCreator) {
  DebugCreator(:final element) =>
    element.findAncestorWidgetOfExactType<SnackBar>() != null,
  _ => false,
};

Rect _visiblePartOf(RenderBox box, Rect area) {
  var visible = area;
  RenderObject child = box;
  for (var parent = box.parent; parent != null; parent = parent.parent) {
    final clip = parent.describeApproximatePaintClip(child);
    if (clip != null) {
      visible = visible.intersect(
        MatrixUtils.transformRect(parent.getTransformTo(null), clip),
      );
    }
    child = parent;
  }
  return visible;
}

/// Only what listens counts, not a colour that happens to lie under the finger: inside
/// the box, or directly around it when the box itself is hit.
bool _reaches(Iterable<HitTestEntry> path, RenderBox box) {
  final targets = [for (final entry in path) entry.target];
  final around = targets.contains(box) ? _lineOf(box) : const <RenderObject>[];
  return targets.any(
    (target) =>
        target is RenderEditable && target == box ||
        target is RenderPointerListener &&
            target.onPointerDown != null &&
            _lineOf(target).contains(box) ||
        target is RenderSemanticsGestureHandler &&
            _saysTouch(target) &&
            around.contains(target),
  );
}

/// Whether [other] is painted after [box] and beside it. What lies around the box does
/// not cover it: there the finger has fallen through.
bool _covers(RenderObject other, RenderBox box) {
  final mine = _lineOf(box);
  final theirs = _lineOf(other);
  var i = 0;
  while (i < mine.length && i < theirs.length && mine[i] == theirs[i]) {
    i++;
  }
  if (i == mine.length || i == theirs.length) return false;
  RenderObject? upper;
  mine[i - 1].visitChildren((child) {
    if (child == mine[i] || child == theirs[i]) upper = child;
  });
  return upper == theirs[i];
}

/// From the root down to [object].
List<RenderObject> _lineOf(RenderObject object) => [
  if (object.parent case final parent?) ..._lineOf(parent),
  object,
];

String _describe(RenderBox box, Rect area) {
  final words = <String>[
    if (box case SemanticsAnnotationsMixin(:final properties))
      ?properties.label ?? properties.attributedLabel?.string,
  ];
  void read(RenderObject object) {
    if (object is RenderParagraph) words.add(object.text.toPlainText());
    if (object case SemanticsAnnotationsMixin(:final properties)) {
      if (properties.label case final label?) words.add(label);
    }
    object.visitChildren(read);
  }

  if (words.isEmpty) box.visitChildren(read);
  final name = words.where((word) => word.trim().isNotEmpty).take(3).join(', ');
  return '"$name" '
      '(${_round(area.width)} x ${_round(area.height)} '
      'at ${_round(area.left)}, ${_round(area.top)}), made by\n'
      '  ${_creatorOf(box)}';
}

String _creatorOf(RenderObject object) {
  final creator = object.debugCreator;
  return creator is DebugCreator
      ? creator.element.debugGetCreatorChain(9)
      : '${object.runtimeType}';
}

String _round(double value) => value.round().toString();
