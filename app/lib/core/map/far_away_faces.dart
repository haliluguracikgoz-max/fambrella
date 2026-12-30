import 'package:fambrella/core/map/map_items.dart';
import 'package:fambrella/core/map/map_scene.dart';
import 'package:fambrella/core/map/map_view.dart';
import 'package:fambrella/core/map/marker_painter.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/material.dart';

/// Lies over a map and keeps the faces of those who are far away at its edge, in the
/// direction where they are. A tap means the person, and the map flies there.
class FarAwayFaces extends StatelessWidget {
  const FarAwayFaces(
    this.items, {
    required this.view,
    required this.padding,
    this.photoOf,
    super.key,
  });

  final List<MapItem> items;

  /// What the map shows right now.
  final MapView view;
  final EdgeInsets padding;
  final PhotoOf? photoOf;

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      for (final marker in MapScene.atTheEdge(
        items,
        view: view,
        padding: padding,
        colors: context.colors,
        photoOf: photoOf,
      ))
        Positioned.fromRect(
          rect: (marker.at - marker.painter.anchor) & marker.painter.size,
          child: GestureDetector(
            onTapUp: (details) {
              final part = marker.painter.partAt(
                details.localPosition - marker.painter.anchor,
              );
              if (part != null) marker.people[part].onTap?.call();
            },
            child: CustomPaint(painter: _Drawing(marker.painter)),
          ),
        ),
    ],
  );
}

class _Drawing extends CustomPainter {
  const _Drawing(this.marker);

  final MarkerPainter marker;

  @override
  void paint(Canvas canvas, Size size) => marker.paint(canvas);

  @override
  bool shouldRepaint(_Drawing old) => old.marker != marker;
}
