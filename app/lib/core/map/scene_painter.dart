import 'package:fambrella/core/map/map_scene.dart';
import 'package:fambrella/core/map/map_view.dart';
import 'package:flutter/widgets.dart';

/// Draws [scene] with Flutter: over the drawn map, and in place of the real one until
/// that is there.
void paintScene(Canvas canvas, MapScene scene, MapView view) {
  for (final area in scene.areas) {
    final at = view.offsetOf(area.at);
    final radius = view.pixels(area.radiusM, area.at.lat);
    canvas
      ..drawCircle(at, radius, Paint()..color = area.fill)
      ..drawCircle(at, radius, mapBrush(area.line, area.lineWidth));
  }
  for (final way in scene.ways) {
    _way(canvas, way, view);
  }
  for (final marker in scene.markers) {
    final corner = view.offsetOf(marker.at) - marker.painter.anchor;
    canvas
      ..save()
      ..translate(corner.dx, corner.dy);
    marker.painter.paint(canvas);
    canvas.restore();
  }
}

void _way(Canvas canvas, MapWay way, MapView view) {
  final path = Path()
    ..addPolygon([for (final point in way.points) view.offsetOf(point)], false);
  if (!way.isDotted) {
    canvas
      ..drawPath(path, mapBrush(way.edge, way.edgeWidth))
      ..drawPath(path, mapBrush(way.color, way.width));
    return;
  }
  for (final metric in path.computeMetrics()) {
    for (var d = 0.0; d < metric.length; d += MapWay.dotStep) {
      canvas.drawCircle(
        metric.getTangentForOffset(d)!.position,
        MapWay.dot / 2,
        Paint()..color = way.color,
      );
    }
  }
}

Paint mapBrush(Color color, double width) => Paint()
  ..color = color
  ..style = PaintingStyle.stroke
  ..strokeCap = StrokeCap.round
  ..strokeJoin = StrokeJoin.round
  ..strokeWidth = width;
