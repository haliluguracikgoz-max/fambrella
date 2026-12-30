import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/map/fb_map.dart';
import 'package:fambrella/core/map/map_proof.dart';
import 'package:fambrella/core/map/map_view.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:maplibre_gl/maplibre_gl.dart' as ml;

/// The native half of MapLibre for tests: it looks where it is told to at once, keeps
/// what was put on it, and remembers how the camera went there. As on a phone, a finger
/// that lifts ends every move that has begun before the map hears of it.
class FakeNativeMap extends ml.MapLibrePlatform {
  /// From now on every map of this test is one of these, the newest last.
  static List<FakeNativeMap> install() {
    final before = ml.MapLibrePlatform.createInstance;
    addTearDown(() => ml.MapLibrePlatform.createInstance = before);
    final all = <FakeNativeMap>[];
    ml.MapLibrePlatform.createInstance = () {
      final map = FakeNativeMap();
      all.add(map);
      return map;
    };
    return all;
  }

  late ml.CameraPosition camera;
  late String style;

  /// `jump`, `ease 300`, `fly 1400`.
  final moves = <String>[];
  final sources = <String, Json>{};
  final layers = <String>[];
  final images = <String>{};

  List<Json> features(String source) => [
    for (final feature in sources[source]!['features'] as List) feature as Json,
  ];

  /// What `readMapProvider` finds on the screen: land, and the square of [MapProof] in
  /// the middle if it was put there and [draws] what it was given.
  Future<List<List<int>>?> read(
    Size size,
    List<Offset> points, {
    required bool? draws,
  }) async {
    if (draws == null) return null;
    final isThere = features('fb-markers').any(
      (feature) => (feature['properties'] as Json)['image'] == MapProof.image,
    );
    if (isThere) proofs++;
    final color = draws && isThere ? MapProof.color.toARGB32() : 0xFFF1F3F7;
    return [List.filled(points.length, color)];
  }

  /// How often somebody has looked while the square was there.
  int proofs = 0;

  /// Where the markers stand, from back to front.
  List<GeoPoint> get places => [
    for (final feature in features('fb-markers'))
      switch ((feature['geometry'] as Json)['coordinates']) {
        [final double lng, final double lat] => GeoPoint(lat, lng),
        final other => throw StateError('$other'),
      },
  ];

  /// What the native map shows on a widget of [size].
  MapView view(Size size) => MapView.at(
    GeoPoint(camera.target.latitude, camera.target.longitude),
    position: size.center(Offset.zero),
    zoom: camera.zoom,
    size: size,
  );

  /// The style has arrived. It has the names of the streets already.
  void loadStyle() {
    sources.clear();
    images.clear();
    layers
      ..clear()
      ..addAll(['land', 'street', 'house-number', 'town']);
    onMapStyleLoadedPlatform(null);
  }

  /// A finger takes the map to [to].
  void go(ml.CameraPosition to) {
    camera = to;
    onCameraMovePlatform(to);
  }

  /// A single tap, after the time in which a second one would have come.
  void click(GeoPoint at) => onMapClickPlatform({
    'point': const math.Point<double>(0, 0),
    'latLng': ml.LatLng(at.lat, at.lng),
  });

  /// Where a move that has just begun set out from.
  ml.CameraPosition? _from;

  /// Android's `onSingleTapUp`, which calls `cancelTransitions`.
  void _onLifted() {
    final from = _from;
    if (from == null) return;
    _from = null;
    moves.add('stopped');
    go(from);
  }

  Future<bool> _take(String how, ml.CameraUpdate update) async {
    moves.add(how);
    final [kind, position] = update.toJson() as List;
    if (kind != 'newCameraPosition') throw StateError('$kind');
    if (how != 'jump') {
      _from = camera;
      scheduleMicrotask(() => _from = null);
    }
    go(ml.CameraPosition.fromMap(position)!);
    return true;
  }

  @override
  Widget buildView(
    Json creationParams,
    ml.OnPlatformViewCreatedCallback onPlatformViewCreated,
    Set<Factory<OneSequenceGestureRecognizer>>? gestureRecognizers,
  ) => _NativeView(() {
    style = creationParams['styleString'] as String;
    camera = ml.CameraPosition.fromMap(
      creationParams['initialCameraPosition'],
    )!;
    onPlatformViewCreated(0);
  }, onLifted: _onLifted);

  @override
  Future<void> initPlatform(int id) async {}

  @override
  Future<ml.CameraPosition?> updateMapOptions(Json optionsUpdate) async {
    style = optionsUpdate['styleString'] as String? ?? style;
    return null;
  }

  @override
  Future<bool?> moveCamera(ml.CameraUpdate cameraUpdate) =>
      _take('jump', cameraUpdate);

  @override
  Future<bool> easeCamera(
    ml.CameraUpdate cameraUpdate, {
    Duration? duration,
    ml.CameraAnimationInterpolation? interpolation,
  }) => _take('ease ${duration!.inMilliseconds}', cameraUpdate);

  @override
  Future<bool?> animateCamera(
    ml.CameraUpdate cameraUpdate, {
    Duration? duration,
  }) => _take('fly ${duration!.inMilliseconds}', cameraUpdate);

  @override
  Future<List<dynamic>> getLayerIds() async => layers;

  @override
  Future<void> addGeoJsonSource(
    String sourceId,
    Json geojson, {
    String? promoteId,
  }) async => sources[sourceId] = geojson;

  /// Only for those that say it: how much of a shape the map may leave out.
  final tolerances = <String, double?>{};

  @override
  Future<void> addSource(
    String sourceId,
    ml.SourceProperties properties,
  ) async {
    final source = properties as ml.GeojsonSourceProperties;
    sources[sourceId] = source.data! as Json;
    tolerances[sourceId] = source.tolerance;
  }

  @override
  Future<void> setGeoJsonSource(String sourceId, Json geojson) async =>
      sources[sourceId] = geojson;

  @override
  Future<void> addImage(
    String name,
    Uint8List bytes, [
    bool sdf = false,
  ]) async => images.add(name);

  void _addLayer(String id, String? below) =>
      layers.insert(below == null ? layers.length : layers.indexOf(below), id);

  @override
  Future<void> addFillLayer(
    String sourceId,
    String layerId,
    Json properties, {
    required bool enableInteraction,
    String? belowLayerId,
    String? sourceLayer,
    double? minzoom,
    double? maxzoom,
    dynamic filter,
  }) async => _addLayer(layerId, belowLayerId);

  @override
  Future<void> addLineLayer(
    String sourceId,
    String layerId,
    Json properties, {
    required bool enableInteraction,
    String? belowLayerId,
    String? sourceLayer,
    double? minzoom,
    double? maxzoom,
    dynamic filter,
  }) async => _addLayer(layerId, belowLayerId);

  @override
  Future<void> addSymbolLayer(
    String sourceId,
    String layerId,
    Json properties, {
    required bool enableInteraction,
    String? belowLayerId,
    String? sourceLayer,
    double? minzoom,
    double? maxzoom,
    dynamic filter,
  }) async => _addLayer(layerId, belowLayerId);

  // The app needs nothing else of it.
  @override
  dynamic noSuchMethod(Invocation invocation) =>
      throw UnsupportedError('${invocation.memberName}');
}

class _NativeView extends StatefulWidget {
  const _NativeView(this.onCreated, {required this.onLifted});

  final VoidCallback onCreated;
  final VoidCallback onLifted;

  @override
  State<_NativeView> createState() => _NativeViewState();
}

class _NativeViewState extends State<_NativeView> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => widget.onCreated());
  }

  /// Flutter hands a finger on to Android after every widget has heard of it.
  void _onDown(PointerDownEvent down) {
    final router = GestureBinding.instance.pointerRouter;
    void hear(PointerEvent event) {
      if (event is! PointerUpEvent && event is! PointerCancelEvent) return;
      router.removeRoute(down.pointer, hear);
      if (event is PointerUpEvent) widget.onLifted();
    }

    router.addRoute(down.pointer, hear);
  }

  // A view of Android feels every finger.
  @override
  Widget build(BuildContext context) => Listener(
    behavior: HitTestBehavior.opaque,
    onPointerDown: _onDown,
    child: const SizedBox.expand(),
  );
}
