import 'dart:math' as math;

import 'package:fambrella/core/map/fb_map.dart';
import 'package:fambrella/core/map/map_colors.dart';
import 'package:fambrella/core/map/marker_painter.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';

/// A stand-in for the real map in tests and pictures: the shape of Istanbul, made-up
/// streets, and exactly the same markers. Needs no network and no native view.
class DrawnMap extends StatefulWidget {
  const DrawnMap(this.setup, {super.key});

  final MapSetup setup;

  @override
  State<DrawnMap> createState() => _DrawnMapState();
}

class _DrawnMapState extends State<DrawnMap> implements MapSurface {
  late MapCamera _camera = widget.setup.camera;
  Offset _shift = Offset.zero;

  @override
  void initState() {
    super.initState();
    widget.setup.controller?.attach(this);
  }

  @override
  void didUpdateWidget(DrawnMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.setup.controller != widget.setup.controller) {
      oldWidget.setup.controller?.detach(this);
      widget.setup.controller?.attach(this);
    }
  }

  @override
  void dispose() {
    widget.setup.controller?.detach(this);
    super.dispose();
  }

  @override
  void move(MapCamera camera, {required bool animate}) {
    _camera = camera;
    _shift = Offset.zero;
    // The controller may call this while the map is being built.
    if (mounted && context.debugDoingBuild == false) setState(() {});
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final setup = widget.setup;
      final view = MapView.of(
        _camera,
        constraints.biggest,
        setup.padding,
      ).shifted(_shift);
      return GestureDetector(
        onTapUp: (details) {
          final hit = _hit(view, details.localPosition);
          if (hit?.onTap != null) {
            hit!.onTap!();
          } else {
            setup.onTap?.call(view.pointAt(details.localPosition));
          }
        },
        onLongPressStart: setup.onLongPress == null
            ? null
            : (details) =>
                  setup.onLongPress!(view.pointAt(details.localPosition)),
        onPanUpdate: setup.gestures
            ? (details) {
                setState(() => _shift += details.delta);
                setup.controller?.center.value = view.pointAt(
                  setup.padding
                      .deflateRect(Offset.zero & constraints.biggest)
                      .center,
                );
                setup.onMovedByHand?.call();
              }
            : null,
        child: ClipRect(
          child: CustomPaint(
            size: constraints.biggest,
            painter: _MapPainter(
              view,
              setup.items,
              context.colors,
              context.type,
            ),
          ),
        ),
      );
    },
  );

  /// The topmost item under the finger.
  MapItem? _hit(MapView view, Offset position) {
    for (final item in widget.setup.items.reversed) {
      final (at, reach) = switch (item) {
        MapPerson(:final at) => (view.offsetOf(at).translate(0, -30), 30.0),
        MapPlace(:final at) || MapPin(:final at) => (view.offsetOf(at), 24.0),
        MapLine() => (null, 0.0),
      };
      if (at != null && (at - position).distance <= reach) return item;
    }
    return null;
  }
}

/// A camera applied to a size.
@immutable
class MapView {
  const MapView({required this.size, required this.zoom, required this.origin});

  factory MapView.of(MapCamera camera, Size size, EdgeInsets padding) {
    final free = padding.deflateRect(Offset.zero & size);
    final (point, zoom) = _target(camera, free);
    final world = Mercator.worldSize(zoom);
    return MapView(
      size: size,
      zoom: zoom,
      origin:
          Offset(Mercator.x(point.lng) * world, Mercator.y(point.lat) * world) -
          free.center,
    );
  }

  static (GeoPoint, double) _target(MapCamera camera, Rect free) {
    switch (camera) {
      case MapAt(:final point, :final zoom):
        return (point, zoom);
      case MapFit(:final points, :final maxZoom):
        if (points.isEmpty) return (const GeoPoint(41.02, 29), 10);
        final bounds = GeoBounds.of(points);
        final zoom = Mercator.zoomFor(
          bounds,
          math.max(40, free.width - 96),
          math.max(40, free.height - 128),
        );
        return (bounds.center, zoom.clamp(3.0, maxZoom));
    }
  }

  final Size size;
  final double zoom;

  /// The upper left corner in world pixels.
  final Offset origin;

  MapView shifted(Offset by) =>
      MapView(size: size, zoom: zoom, origin: origin - by);

  Offset offsetOf(GeoPoint point) {
    final world = Mercator.worldSize(zoom);
    return Offset(
          Mercator.x(point.lng) * world,
          Mercator.y(point.lat) * world,
        ) -
        origin;
  }

  GeoPoint pointAt(Offset position) {
    final world = Mercator.worldSize(zoom);
    final at = position + origin;
    return GeoPoint(Mercator.lat(at.dy / world), Mercator.lng(at.dx / world));
  }

  double pixels(double metres, double lat) =>
      metres / Mercator.metresPerPixel(lat, zoom);

  @override
  bool operator ==(Object other) =>
      other is MapView &&
      other.size == size &&
      other.zoom == zoom &&
      other.origin == origin;

  @override
  int get hashCode => Object.hash(size, zoom, origin);
}

class _MapPainter extends CustomPainter {
  _MapPainter(this.view, this.items, this.colors, this.type);

  final MapView view;
  final List<MapItem> items;
  final FbColors colors;
  final FbType type;

  late final _map = MapColors.of(colors);

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = _map.land);
    _parks(canvas);
    _streets(canvas, size);
    _water(canvas);
    _bridges(canvas);
    _labels(canvas, size);
    for (final item in items) {
      switch (item) {
        case MapLine():
          _line(canvas, item);
        case MapPlace():
          _place(canvas, item);
        case MapPin():
          _pin(canvas, item);
        case MapPerson():
          _person(canvas, item);
      }
    }
  }

  Path _path(List<(double, double)> points, {bool close = true}) {
    final path = Path();
    for (final (i, (lat, lng)) in points.indexed) {
      final at = view.offsetOf(GeoPoint(lat, lng));
      i == 0 ? path.moveTo(at.dx, at.dy) : path.lineTo(at.dx, at.dy);
    }
    if (close) path.close();
    return path;
  }

  Paint _brush(Color color, double width) => Paint()
    ..color = color
    ..style = PaintingStyle.stroke
    ..strokeCap = StrokeCap.round
    ..strokeJoin = StrokeJoin.round
    ..strokeWidth = width;

  void _parks(Canvas canvas) {
    final paint = Paint()..color = _map.green;
    for (final (lat, lng, radius) in _parkSpots) {
      final r = view.pixels(radius, lat);
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromCenter(
            center: view.offsetOf(GeoPoint(lat, lng)),
            width: r * 2.3,
            height: r * 1.6,
          ),
          Radius.circular(r * 0.7),
        ),
        paint,
      );
    }
  }

  void _water(Canvas canvas) => canvas
    ..drawPath(_path([..._europe, ..._asia]), Paint()..color = _map.water)
    ..drawPath(
      _path(_goldenHorn, close: false),
      _brush(_map.water, math.max(3, view.pixels(420, 41.03))),
    );

  void _bridges(Canvas canvas) {
    final width = math.max(2.5, view.pixels(38, 41.05));
    for (final bridge in _bridgeLines) {
      _road(canvas, _path(bridge, close: false), width);
    }
  }

  void _road(Canvas canvas, Path path, double width) => canvas
    ..drawPath(path, _brush(_map.roadEdge, width + 2))
    ..drawPath(path, _brush(_map.road, width));

  /// A bent grid with holes, the same at every look: enough to read as a city.
  void _streets(Canvas canvas, Size size) {
    for (final (metres, width, keep) in const [
      (190.0, 9.0, 0.8),
      (820.0, 17.0, 0.92),
      (3400.0, 26.0, 1.0),
    ]) {
      final cell = view.pixels(metres, 41);
      if (cell < 26) continue;
      const slope = 0.12;
      Offset node(int x, int y) => Offset(
        (x + (_noise(x, y, metres) - 0.5) * 0.34) * cell,
        (y + (_noise(y, x, metres + 7) - 0.5) * 0.34 + x * slope) * cell,
      ).translate(-view.origin.dx, -view.origin.dy);

      // Cells count from the corner of the world, so that streets stay in place.
      final x0 = (view.origin.dx / cell).floor() - 1;
      final x1 = ((view.origin.dx + size.width) / cell).ceil() + 1;
      final path = Path();
      for (var x = x0; x <= x1; x++) {
        final y0 = (view.origin.dy / cell - x * slope).floor() - 2;
        final y1 =
            ((view.origin.dy + size.height) / cell - x * slope).ceil() + 2;
        for (var y = y0; y <= y1; y++) {
          final a = node(x, y);
          if (_noise(x, y, metres + 1) < keep) {
            final b = node(x + 1, y);
            path
              ..moveTo(a.dx, a.dy)
              ..lineTo(b.dx, b.dy);
          }
          if (_noise(x, y, metres + 2) < keep) {
            final b = node(x, y + 1);
            path
              ..moveTo(a.dx, a.dy)
              ..lineTo(b.dx, b.dy);
          }
        }
      }
      _road(canvas, path, view.pixels(width, 41).clamp(1.4, 13.0));
    }
  }

  static double _noise(int x, int y, double seed) {
    final v = math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return v - v.floorToDouble();
  }

  void _labels(Canvas canvas, Size size) {
    final area = (Offset.zero & size).inflate(40);
    for (final (name, lat, lng, from) in _names) {
      if (view.zoom < from || view.zoom > from + 5) continue;
      final at = view.offsetOf(GeoPoint(lat, lng));
      if (!area.contains(at)) continue;
      TextPainter painter(TextStyle style) => TextPainter(
        text: TextSpan(text: name, style: style),
        textDirection: TextDirection.ltr,
      )..layout();
      final text = painter(type.caption.copyWith(color: _map.label));
      final offset = at - Offset(text.width / 2, text.height / 2);
      // `foreground` and `color` exclude each other, so the halo starts anew.
      painter(
        TextStyle(
          fontFamily: FbType.family,
          fontWeight: type.caption.fontWeight,
          fontSize: type.caption.fontSize,
          height: type.caption.height,
          foreground: _brush(_map.halo, 3),
        ),
      ).paint(canvas, offset);
      text.paint(canvas, offset);
    }
  }

  void _line(Canvas canvas, MapLine line) {
    if (line.points.length < 2) return;
    final path = _path([
      for (final p in line.points) (p.lat, p.lng),
    ], close: false);
    final color = mapTone(colors, line.tone);
    if (!line.dashed) {
      canvas.drawPath(path, _brush(color, 4));
      return;
    }
    // Round dots, 9 apart.
    for (final metric in path.computeMetrics()) {
      for (var d = 0.0; d < metric.length; d += 9) {
        canvas.drawCircle(
          metric.getTangentForOffset(d)!.position,
          2,
          Paint()..color = color,
        );
      }
    }
  }

  void _circle(Canvas canvas, Offset at, double radius, Color color) => canvas
    ..drawCircle(at, radius, Paint()..color = color.withValues(alpha: 0.14))
    ..drawCircle(at, radius, _brush(color.withValues(alpha: 0.5), 1.5));

  void _sign(Canvas canvas, Offset at, SignMarkerPainter sign) {
    canvas
      ..save()
      ..translate(at.dx - sign.size.width / 2, at.dy - sign.size.height / 2);
    sign.paint(canvas);
    canvas.restore();
  }

  void _place(Canvas canvas, MapPlace place) {
    final at = view.offsetOf(place.at);
    _circle(
      canvas,
      at,
      math.max(16, view.pixels(place.radiusM, place.at.lat)),
      place.isLit ? colors.rain : colors.inkSoft,
    );
    _sign(
      canvas,
      at,
      SignMarkerPainter(
        icon: place.icon,
        fill: colors.card,
        foreground: colors.ink,
      ),
    );
  }

  void _pin(Canvas canvas, MapPin pin) {
    final fill = mapTone(colors, pin.tone);
    final onDark =
        ThemeData.estimateBrightnessForColor(fill) == Brightness.dark;
    _sign(
      canvas,
      view.offsetOf(pin.at),
      SignMarkerPainter(
        icon: pin.icon,
        fill: fill,
        foreground: onDark ? Colors.white : FbColors.inkOnTint,
        diameter: 32,
      ),
    );
  }

  void _person(Canvas canvas, MapPerson person) {
    final at = view.offsetOf(person.at);
    final tint = colors.tint(person.colorIndex);
    final area = person.approximateRadiusM;
    if (area != null) {
      final radius = math.max(26, view.pixels(area, person.at.lat)).toDouble();
      final text = TextPainter(
        text: TextSpan(
          text: person.name.split(' ').first,
          style: type.caption.copyWith(
            color: colors.ink,
            fontWeight: FontWeight.w600,
          ),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      canvas
        ..drawCircle(at, radius, Paint()..color = tint.withValues(alpha: 0.35))
        ..drawCircle(at, radius, _brush(person.isLit ? colors.sun : tint, 2));
      text.paint(canvas, at - Offset(text.width / 2, text.height / 2));
      return;
    }
    final accuracy = person.accuracyM;
    if (accuracy != null) {
      final radius = view.pixels(accuracy, person.at.lat);
      if (radius > 24) _circle(canvas, at, radius, tint);
    }
    final marker = PersonMarkerPainter(
      name: person.name,
      colorIndex: person.colorIndex,
      state: person.state,
      isLit: person.isLit,
      colors: colors,
    );
    canvas
      ..save()
      ..translate(at.dx - marker.tip.dx, at.dy - marker.tip.dy);
    marker.paint(canvas);
    canvas.restore();
  }

  @override
  bool shouldRepaint(_MapPainter old) =>
      old.view != view || old.items != items || old.colors != colors;

  // The coasts of the Bosphorus, roughly, as latitude and longitude.
  static const _europe = [
    (40.70, 28.40),
    (40.955, 28.70),
    (40.958, 28.823),
    (40.972, 28.872),
    (40.984, 28.899),
    (40.990, 28.920),
    (41.001, 28.953),
    (41.003, 28.964),
    (41.005, 28.983),
    (41.0165, 28.986),
    (41.0215, 28.976),
    (41.026, 28.983),
    (41.039, 29.000),
    (41.047, 29.027),
    (41.058, 29.036),
    (41.068, 29.044),
    (41.077, 29.044),
    (41.085, 29.0565),
    (41.097, 29.057),
    (41.108, 29.056),
    (41.113, 29.058),
    (41.124, 29.069),
    (41.138, 29.058),
    (41.152, 29.053),
    (41.167, 29.057),
    (41.181, 29.075),
    (41.205, 29.098),
    (41.234, 29.111),
    (41.60, 29.05),
  ];
  static const _asia = [
    (41.60, 29.30),
    (41.218, 29.153),
    (41.205, 29.127),
    (41.174, 29.088),
    (41.160, 29.083),
    (41.146, 29.087),
    (41.131, 29.096),
    (41.117, 29.092),
    (41.100, 29.066),
    (41.082, 29.067),
    (41.074, 29.059),
    (41.051, 29.052),
    (41.044, 29.044),
    (41.034, 29.027),
    (41.027, 29.014),
    (41.021, 29.006),
    (41.008, 29.009),
    (40.997, 29.017),
    (40.991, 29.022),
    (40.985, 29.020),
    (40.979, 29.024),
    (40.976, 29.033),
    (40.969, 29.033),
    (40.963, 29.052),
    (40.952, 29.095),
    (40.922, 29.130),
    (40.888, 29.185),
    (40.70, 29.50),
  ];
  static const _goldenHorn = [
    (41.021, 28.980),
    (41.023, 28.968),
    (41.032, 28.955),
    (41.043, 28.944),
    (41.056, 28.945),
  ];
  static const _bridgeLines = [
    [(41.0492, 29.0265), (41.0455, 29.0338), (41.0418, 29.0412)],
    [(41.0925, 29.0520), (41.0912, 29.0615), (41.0898, 29.0710)],
  ];
  static const _parkSpots = [
    (41.013, 28.981, 330.0),
    (41.049, 29.015, 380.0),
    (41.027, 29.068, 620.0),
    (41.109, 29.053, 360.0),
    (40.981, 29.044, 260.0),
    (41.183, 28.985, 3600.0),
    (41.013, 29.022, 420.0),
  ];
  static const _names = [
    ('Kadıköy', 40.9905, 29.0330, 11.0),
    ('Üsküdar', 41.0255, 29.0265, 11.0),
    ('Beşiktaş', 41.0465, 29.0050, 11.0),
    ('Fatih', 41.0160, 28.9500, 11.0),
    ('Şişli', 41.0620, 28.9870, 11.0),
    ('Moda', 40.9815, 29.0265, 13.0),
    ('Fenerbahçe', 40.9735, 29.0440, 13.0),
    ('Acıbadem', 41.0010, 29.0440, 13.0),
    ('Karaköy', 41.0252, 28.9775, 13.0),
    ('Cihangir', 41.0315, 28.9835, 13.0),
  ];
}
