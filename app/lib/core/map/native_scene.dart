import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:collection/collection.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/core/map/glides.dart';
import 'package:fambrella/core/map/map_proof.dart';
import 'package:fambrella/core/map/map_scene.dart';
import 'package:fambrella/core/map/marker_painter.dart';
import 'package:flutter/widgets.dart';
import 'package:maplibre_gl/maplibre_gl.dart' as ml;

/// Turns the drawing of a marker into an image with [ratio] pixels for every logical one.
typedef DrawMarker =
    Future<Uint8List> Function(MarkerPainter painter, double ratio);

/// A scene as part of the native map, so that it sticks to the streets under a finger.
/// Belongs to one loaded style: with another style everything in here is gone.
class NativeScene {
  NativeScene(this._map, {required this.ratio, required this.draw});

  final ml.MapLibreMapController _map;
  final double ratio;
  final DrawMarker draw;

  static const _areas = 'fb-areas';
  static const _ways = 'fb-ways';
  static const _markers = 'fb-markers';

  /// The first layer with names in `tiles/src/style`. Circles lie below all of them.
  static const _names = 'house-number';

  static const _isDotted = [
    '==',
    ['get', 'dotted'],
    true,
  ];

  final _images = <MarkerPainter, String>{};
  final _sent = <String, Json>{};

  /// Prepares the layers, from back to front.
  Future<void> begin() async {
    for (final source in [_areas, _ways, _markers]) {
      await _send(source, const []);
    }
    final hasNames = (await _map.getLayerIds()).contains(_names);
    final below = hasNames ? _names : null;
    await _map.addFillLayer(
      _areas,
      '$_areas-fill',
      const ml.FillLayerProperties(fillColor: _fill),
      belowLayerId: below,
      enableInteraction: false,
    );
    Future<void> line(
      String source,
      String name,
      ml.LineLayerProperties look, {
      Object? filter,
      String? below,
    }) => _map.addLineLayer(
      source,
      '$source-$name',
      look,
      filter: filter,
      belowLayerId: below,
      enableInteraction: false,
    );
    await line(
      _areas,
      'line',
      const ml.LineLayerProperties(
        lineColor: _line,
        lineWidth: ['get', 'width'],
      ),
      below: below,
    );
    await line(
      _ways,
      'edge',
      const ml.LineLayerProperties(
        lineColor: _fill,
        lineWidth: ['get', 'edgeWidth'],
        lineCap: 'round',
        lineJoin: 'round',
      ),
      filter: ['!', _isDotted],
    );
    await line(
      _ways,
      'line',
      const ml.LineLayerProperties(
        lineColor: _line,
        lineWidth: ['get', 'width'],
        lineCap: 'round',
        lineJoin: 'round',
      ),
      filter: ['!', _isDotted],
    );
    // A dash without any length has two round ends: a dot.
    await line(
      _ways,
      'dots',
      const ml.LineLayerProperties(
        lineColor: _line,
        lineWidth: MapWay.dot,
        lineCap: 'round',
        lineDasharray: [0, MapWay.dotStep / MapWay.dot],
      ),
      filter: _isDotted,
    );
    await _map.addSymbolLayer(
      _markers,
      '$_markers-symbol',
      const ml.SymbolLayerProperties(
        iconImage: ['get', 'image'],
        iconAnchor: 'top-left',
        iconOffset: [
          'array',
          'number',
          2,
          ['get', 'offset'],
        ],
        // Nothing makes a marker give way, but the names of the map give way to it.
        iconAllowOverlap: true,
        iconIgnorePlacement: false,
        symbolSortKey: ['get', 'order'],
      ),
      enableInteraction: false,
    );
  }

  static const _fill = [
    'to-color',
    ['get', 'fill'],
  ];
  static const _line = [
    'to-color',
    ['get', 'line'],
  ];

  /// Shows [scene] with everything where [glides] has it right now. Sends only what is
  /// not the same as before. With [proof] a square for [MapProof] stands there, above
  /// all; without [symbols] everything is left out that [paintSymbols] draws.
  Future<void> show(
    MapScene scene,
    Glides glides, {
    GeoPoint? proof,
    bool symbols = true,
  }) async {
    // Read at once, because the way goes on while images are being drawn.
    final areas = [
      for (final area in scene.areas) areaFeature(area, glides.middleOf(area)),
    ];
    final places = [for (final marker in scene.markers) glides.placeOf(marker)];
    final markers = <Json>[
      if (symbols)
        for (final (i, marker) in scene.markers.indexed)
          markerFeature(
            marker,
            places[i],
            image: await _imageOf(marker.painter),
            order: i,
          ),
      if (proof != null) await _proofAt(proof, order: scene.markers.length),
    ];
    await _send(_areas, areas);
    await _send(_ways, [
      for (final way in scene.ways)
        if (symbols || !way.isDotted) wayFeature(way),
    ]);
    await _send(_markers, markers);
  }

  bool _hasProof = false;

  Future<Json> _proofAt(GeoPoint at, {required int order}) async {
    if (!_hasProof) await _map.addImage(MapProof.image, MapProof.bytes);
    _hasProof = true;
    final half = MapProof.width / ratio / 2;
    return _feature('Point', _position(at), {
      'image': MapProof.image,
      'offset': [-half, -half],
      'order': order,
    });
  }

  Future<String> _imageOf(MarkerPainter painter) async {
    if (_images[painter] case final name?) return name;
    final bytes = await draw(painter, ratio);
    final name = 'fb-${_images.length}';
    await _map.addImage(name, bytes);
    return _images[painter] = name;
  }

  Future<void> _send(String source, List<Json> features) async {
    final before = _sent[source];
    final next = <String, dynamic>{
      'type': 'FeatureCollection',
      'features': features,
    };
    if (before == null && source == _areas) {
      // The map leaves out points that seem to change nothing. On a circle one sees it.
      await _map.addSource(
        source,
        ml.GeojsonSourceProperties(data: next, tolerance: 0),
      );
    } else if (before == null) {
      await _map.addGeoJsonSource(source, next);
    } else if (!const DeepCollectionEquality().equals(before, next)) {
      await _map.setGeoJsonSource(source, next);
    }
    _sent[source] = next;
  }

  static Future<Uint8List> drawn(MarkerPainter painter, double ratio) async {
    final recorder = ui.PictureRecorder();
    painter.paint(Canvas(recorder)..scale(ratio));
    final picture = recorder.endRecording();
    final size = painter.size * ratio;
    final image = await picture.toImage(size.width.ceil(), size.height.ceil());
    picture.dispose();
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    return bytes!.buffer.asUint8List();
  }
}

/// A circle with its real size around [at].
@visibleForTesting
Json areaFeature(MapArea area, GeoPoint at) {
  const corners = 72;
  return _feature(
    'Polygon',
    [
      [
        for (var i = 0; i <= corners; i++)
          _position(at.offset(area.radiusM, i % corners * 360 / corners)),
      ],
    ],
    {
      'fill': cssColor(area.fill),
      'line': cssColor(area.line),
      'width': area.lineWidth,
    },
  );
}

@visibleForTesting
Json wayFeature(MapWay way) => _feature(
  'LineString',
  [for (final point in way.points) _position(point)],
  {
    'line': cssColor(way.color),
    'width': way.width,
    'fill': cssColor(way.edge),
    'edgeWidth': way.edgeWidth,
    'dotted': way.isDotted,
  },
);

@visibleForTesting
Json markerFeature(
  MapMarker marker,
  GeoPoint at, {
  required String image,
  required int order,
}) {
  final anchor = marker.painter.anchor;
  return _feature('Point', _position(at), {
    'image': image,
    // From the upper left corner of the image to the point it stands on.
    'offset': [-anchor.dx, -anchor.dy],
    'order': order,
  });
}

Json _feature(String type, List<Object> coordinates, Json properties) => {
  'type': 'Feature',
  'geometry': {'type': type, 'coordinates': coordinates},
  'properties': properties,
};

List<double> _position(GeoPoint point) => [point.lng, point.lat];

@visibleForTesting
String cssColor(Color color) {
  int part(double value) => (value * 255).round();
  return 'rgba(${part(color.r)},${part(color.g)},${part(color.b)},'
      '${color.a.toStringAsFixed(3)})';
}
