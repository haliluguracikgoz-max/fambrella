import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/map/far_away_faces.dart';
import 'package:fambrella/core/map/fb_map.dart';
import 'package:fambrella/core/map/glides.dart';
import 'package:fambrella/core/map/map_colors.dart';
import 'package:fambrella/core/map/map_copyright.dart';
import 'package:fambrella/core/map/map_photos.dart';
import 'package:fambrella/core/map/map_proof.dart';
import 'package:fambrella/core/map/map_scene.dart';
import 'package:fambrella/core/map/map_view.dart';
import 'package:fambrella/core/map/native_scene.dart';
import 'package:fambrella/core/map/scene_painter.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/network.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:maplibre_gl/maplibre_gl.dart' as ml;

/// How a marker becomes an image. Tests cannot wait for real images.
final drawMarkerProvider = Provider<DrawMarker>((_) => NativeScene.drawn);

/// The map of the app: MapLibre with the streets of our own service.
class RealMap extends ConsumerStatefulWidget {
  const RealMap(this.setup, {super.key});

  final MapSetup setup;

  @override
  ConsumerState<RealMap> createState() => _RealMapState();
}

class _RealMapState extends ConsumerState<RealMap>
    with SingleTickerProviderStateMixin
    implements MapSurface {
  /// How long the native map may take to show what it was given, and to take it away.
  static const _proofTime = Duration(seconds: 3);
  static const _proofStep = Duration(milliseconds: 80);

  /// To the same thing in a new middle.
  static const _shift = Duration(milliseconds: 300);

  /// To something close by, together with a face that glides there.
  static const _walk = Glides.moving;

  /// To another part of the town, out and in again.
  static const _flight = Duration(milliseconds: 1400);

  final _glides = Glides();
  late final Ticker _ticker;
  Duration _lastTick = Duration.zero;
  late final _photos = MapPhotos(() => setState(() {}));

  ml.MapLibreMapController? _map;
  NativeScene? _native;
  String? _style;
  Timer? _patience;

  /// The streets are there, and so is everything on them.
  bool _isReady = false;

  /// The native map does not show the faces on this phone, or nobody can tell, so they
  /// are drawn above it.
  bool _isDrawnAbove = false;

  /// Whenever something has moved on the way to its new place.
  final _moved = ValueNotifier(0);

  late MapCamera _camera = widget.setup.camera;
  bool _isByHand = false;
  Size _size = Size.zero;
  EdgeInsets _padding = EdgeInsets.zero;
  late final _view = ValueNotifier(MapView.of(_camera, _size, _padding));
  late MapScene _scene;
  bool _hasScene = false;

  @override
  void initState() {
    super.initState();
    _ticker = createTicker(_onTick);
    ml.MapLibreMap.useHybridComposition = true;
    _beginToWait();
  }

  @override
  void didUpdateWidget(RealMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    final controller = widget.setup.controller;
    if (oldWidget.setup.controller == controller) return;
    oldWidget.setup.controller?.detach(this);
    controller?.attach(this);
  }

  @override
  void dispose() {
    widget.setup.controller?.detach(this);
    _patience?.cancel();
    _ticker.dispose();
    _photos.dispose();
    _view.dispose();
    _moved.dispose();
    super.dispose();
  }

  // The camera

  @override
  void move(MapCamera camera, {required bool animate}) {
    _camera = camera;
    _isByHand = false;
    if (_size.isEmpty) return;
    _look(animate ? _walk : Duration.zero);
  }

  /// Goes to where [_camera] looks.
  void _look(Duration time) {
    final goal = MapView.of(_camera, _size, _padding);
    final map = _map;
    if (map == null || time == Duration.zero || _isStill) {
      _saw(goal);
      if (map != null) unawaited(quietly(() => map.moveCamera(_to(goal))));
      return;
    }
    final now = _view.value;
    final way = now.offsetOf(goal.center) - _size.center(Offset.zero);
    final isFar =
        way.distance > 1.5 * _size.longestSide ||
        (goal.zoom - now.zoom).abs() > 3;
    unawaited(
      quietly(
        () => isFar
            ? map.animateCamera(_to(goal), duration: _flight)
            : map.easeCamera(_to(goal), duration: time),
      ),
    );
  }

  bool get _isStill => MediaQuery.disableAnimationsOf(context);

  static ml.CameraUpdate _to(MapView view) =>
      ml.CameraUpdate.newCameraPosition(_position(view));

  static ml.CameraPosition _position(MapView view) => ml.CameraPosition(
    target: ml.LatLng(view.center.lat, view.center.lng),
    zoom: view.zoom,
  );

  void _onCameraMove(ml.CameraPosition position) => _saw(
    MapView.at(
      GeoPoint(position.target.latitude, position.target.longitude),
      position: _size.center(Offset.zero),
      zoom: position.zoom,
      size: _size,
    ),
  );

  /// The map shows [view] now.
  void _saw(MapView view) {
    if (!mounted) return;
    final before = _view.value;
    _view.value = view;
    _tell();
    if (view.zoom != before.zoom) _renew();
  }

  void _tell() {
    final view = _view.value;
    widget.setup.controller
      ?..zoom.value = view.zoom
      ..center.value = view.pointAt(
        _padding.deflateRect(Offset.zero & _size).center,
      );
  }

  /// Takes over what the page says about the size and what covers the map.
  void _fit(Size size) {
    final padding = widget.setup.padding;
    if (size == _size && padding == _padding) return;
    final isFirst = _size.isEmpty;
    final isResized = size != _size;
    _size = size;
    _padding = padding;
    if (isFirst) {
      _view.value = MapView.of(_camera, size, padding);
      widget.setup.controller?.attach(this);
    }
    // Whoever hears about it may want to build something new.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (!isFirst && !_isByHand) _look(isResized ? Duration.zero : _shift);
      _tell();
    });
  }

  // What is on the map

  void _renew() {
    final before = _hasScene ? _scene : null;
    final view = _view.value;
    final scene = MapScene(
      widget.setup.items,
      colors: context.colors,
      zoom: view.zoom,
      before: before,
      photoOf: _photos.of,
    );
    _scene = scene;
    _hasScene = true;
    if (before == null) return;
    if (_isStill) {
      _glides.stop();
    } else {
      _glides.follow(before, scene, view: view);
    }
    _show();
  }

  void _show() {
    if (_glides.isMoving && !_ticker.isActive) {
      _lastTick = Duration.zero;
      unawaited(_ticker.start());
    }
    unawaited(_send());
  }

  void _onTick(Duration elapsed) {
    _glides.pass(elapsed - _lastTick);
    _lastTick = elapsed;
    if (!_glides.isMoving) _ticker.stop();
    _moved.value++;
    unawaited(_send());
  }

  bool _isSending = false;
  bool _isStale = false;
  GeoPoint? _proof;

  /// One at a time. What changes in the meantime goes with the next one.
  Future<void> _send() async {
    _isStale = true;
    if (_isSending) return;
    _isSending = true;
    while (_isStale && mounted) {
      _isStale = false;
      final native = _native;
      if (native == null) continue;
      await quietly(
        () => native.show(
          _scene,
          _glides,
          proof: _proof,
          symbols: !_isDrawnAbove,
        ),
      );
    }
    _isSending = false;
  }

  // The native map

  String _styleOf(BuildContext context) {
    final base = ref.watch(appConfigProvider).mapBase;
    final look = context.colors.isDark ? 'dark' : 'light';
    return base
        .replace(
          path: '${base.path}/styles/$look.json',
          queryParameters: {
            'lang': Localizations.localeOf(context).languageCode,
          },
        )
        .toString();
  }

  void _onCreated(ml.MapLibreMapController map) {
    _map = map;
    // It may have been told to look elsewhere since it was asked for.
    _look(Duration.zero);
  }

  Future<void> _onStyleLoaded() async {
    final map = _map;
    if (map == null || !mounted) return;
    final native = _native = NativeScene(
      map,
      ratio: MediaQuery.devicePixelRatioOf(context),
      draw: ref.read(drawMarkerProvider),
    );
    await quietly(native.begin);
    await _send();
    if (!mounted || _native != native) return;
    _patience?.cancel();
    widget.setup.controller?.hasFailed.value = false;
    final draws = ref.read(mapProofProvider).draws ?? await _prove(native);
    if (!mounted || _native != native) return;
    setState(() {
      _isDrawnAbove = !draws;
      _isReady = true;
    });
    if (!draws) await _send();
  }

  /// Finds out whether the native map shows the faces. A phone that does not answer
  /// counts as one that does not show them, until the next map.
  Future<bool> _prove(NativeScene native) async {
    final proof = ref.read(mapProofProvider);
    final read = ref.read(readMapProvider);
    final size = _size * native.ratio;
    final points = MapProof.pointsIn(size);
    Future<bool?> look() async {
      final maps = await read(size, points);
      return maps == null ? null : MapProof.isSeen(maps);
    }

    Future<bool?> until({required bool isSeen}) async {
      bool? last;
      for (var time = Duration.zero; time < _proofTime; time += _proofStep) {
        if (!mounted || _native != native) return null;
        if (isSeen && _proof != _view.value.center) {
          _proof = _view.value.center;
          await _send();
        }
        last = await look() ?? last;
        if (last == isSeen) break;
        await Future<void>.delayed(_proofStep);
      }
      return last;
    }

    final draws = await until(isSeen: true);
    _proof = null;
    await _send();
    if (draws == null) return false;
    // Nobody shall ever see the square itself.
    final isGone = !draws || await until(isSeen: false) == false;
    if (isGone) proof.draws = draws;
    return draws && isGone;
  }

  /// MapLibre never says that it cannot load, and goes on trying. Without a connection
  /// there is only what it has kept, and that comes quickly.
  void _beginToWait() {
    if (_isReady) return;
    _patience?.cancel();
    final isOffline = ref.read(networkProvider).valueOrNull == false;
    _patience = Timer(
      isOffline ? const Duration(seconds: 3) : const Duration(seconds: 10),
      () => widget.setup.controller?.hasFailed.value = true,
    );
  }

  // Fingers

  final _fingers = <int, Offset>{};
  bool _isTap = false;
  bool _isTaken = false;
  (Duration, Offset)? _lastTap;

  void _onDown(PointerDownEvent event) {
    _fingers[event.pointer] = event.localPosition;
    _isTap = _fingers.length == 1;
    final again = switch (_lastTap) {
      (final time, final at) =>
        event.timeStamp - time < kDoubleTapTimeout &&
            (event.localPosition - at).distance < kDoubleTapSlop,
      null => false,
    };
    // Two fingers zoom, and so do two taps.
    if (!_isTap || again) _movedByHand();
  }

  void _onMove(PointerMoveEvent event) {
    final from = _fingers[event.pointer];
    if (from == null || !_isTap) return;
    if ((event.localPosition - from).distance <= kTouchSlop) return;
    _isTap = false;
    _movedByHand();
  }

  void _onUp(PointerUpEvent event) {
    final isTap = _isTap && _fingers.containsKey(event.pointer);
    _fingers.remove(event.pointer);
    _isTap = false;
    if (!isTap) return;
    _lastTap = (event.timeStamp, event.localPosition);
    // The native map ends every move of the camera when it hears of this finger, and it
    // hears of it after every widget. A move that began here would be over at once.
    scheduleMicrotask(() {
      if (mounted) _isTaken = _tap(event.localPosition);
    });
  }

  void _onCancel(PointerCancelEvent event) {
    _fingers.remove(event.pointer);
    _isTap = false;
  }

  void _movedByHand() {
    _isByHand = true;
    widget.setup.onMovedByHand?.call();
  }

  /// Whether there was something under the finger.
  bool _tap(Offset position) => _scene.tap(
    position,
    view: _view.value,
    padding: _padding,
    onCloser: (camera) => move(camera, animate: true),
  );

  /// Nothing under the finger, and no second tap that would have zoomed.
  void _onMapClick(math.Point<double> _, ml.LatLng at) {
    if (_isTaken) return;
    widget.setup.onTap?.call(GeoPoint(at.latitude, at.longitude));
  }

  void _onMapLongClick(math.Point<double> _, ml.LatLng at) =>
      widget.setup.onLongPress?.call(GeoPoint(at.latitude, at.longitude));

  /// A small map inside a page: the finger belongs to the page, except for a tap.
  Widget _quiet(Widget map) => GestureDetector(
    behavior: HitTestBehavior.opaque,
    onTapUp: (details) {
      final at = details.localPosition;
      if (!_tap(at)) widget.setup.onTap?.call(_view.value.pointAt(at));
    },
    child: IgnorePointer(child: map),
  );

  Widget _alive(Widget map) => Listener(
    onPointerDown: _onDown,
    onPointerMove: _onMove,
    onPointerUp: _onUp,
    onPointerCancel: _onCancel,
    child: map,
  );

  @override
  Widget build(BuildContext context) {
    ref.listen(networkProvider, (_, _) => _beginToWait());
    final style = _styleOf(context);
    return LayoutBuilder(
      builder: (context, constraints) {
        final size = constraints.biggest;
        if (size.isEmpty) return const SizedBox();
        _fit(size);
        final setup = widget.setup;
        _photos.want(context, {
          for (final item in setup.items)
            if (item is MapPerson) ?item.photoUrl,
        });
        _renew();
        if (style != _style) {
          final isFirst = _style == null;
          _style = style;
          _native = null;
          _proof = null;
          _isReady = false;
          if (!isFirst) _beginToWait();
        }
        final gestures = setup.gestures;
        final land = MapColors.of(context.colors).land;
        final map = ExcludeSemantics(
          child: ml.MapLibreMap(
            styleString: style,
            initialCameraPosition: _position(_view.value),
            onMapCreated: _onCreated,
            onStyleLoadedCallback: _onStyleLoaded,
            onMapClick: gestures ? _onMapClick : null,
            onMapLongClick: gestures ? _onMapLongClick : null,
            onCameraMove: _onCameraMove,
            trackCameraPosition: true,
            minMaxZoomPreference: const ml.MinMaxZoomPreference(2, 19),
            annotationOrder: const [],
            compassEnabled: false,
            rotateGesturesEnabled: false,
            tiltGesturesEnabled: false,
            scrollGesturesEnabled: gestures,
            zoomGesturesEnabled: gestures,
            foregroundLoadColor: land,
            // Its own button cannot be switched off. The line with the copyright is ours.
            attributionButtonMargins: const math.Point(-200, -200),
            gestureRecognizers: const {
              Factory<OneSequenceGestureRecognizer>(EagerGestureRecognizer.new),
            },
          ),
        );
        return Stack(
          fit: StackFit.expand,
          children: [
            if (gestures) _alive(map) else _quiet(map),
            IgnorePointer(
              child: AnimatedOpacity(
                opacity: _isReady ? 0 : 1,
                duration: _isStill ? Duration.zero : FbMotion.fast,
                child: CustomPaint(painter: _Waiting(this, land)),
              ),
            ),
            if (_isDrawnAbove)
              IgnorePointer(child: CustomPaint(painter: _Symbols(this))),
            ValueListenableBuilder(
              valueListenable: _view,
              builder: (context, view, _) => Stack(
                fit: StackFit.expand,
                children: [
                  MapCopyright(
                    _scene,
                    view: view,
                    padding: setup.padding,
                    isSmall: !gestures,
                  ),
                  FarAwayFaces(
                    setup.items,
                    view: view,
                    padding: setup.padding,
                    photoOf: _photos.of,
                  ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }
}

/// The faces above the streets, on a phone whose native map leaves them out.
class _Symbols extends CustomPainter {
  _Symbols(this.map)
    : super(repaint: Listenable.merge([map._view, map._moved]));

  final _RealMapState map;

  @override
  void paint(Canvas canvas, Size size) =>
      paintSymbols(canvas, map._scene, map._view.value, glides: map._glides);

  @override
  bool shouldRepaint(_Symbols old) => true;
}

/// The faces on plain land, until the streets are there.
class _Waiting extends CustomPainter {
  _Waiting(this.map, this.land)
    : super(repaint: Listenable.merge([map._view, map._moved]));

  final _RealMapState map;
  final Color land;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = land);
    paintScene(canvas, map._scene, map._view.value, glides: map._glides);
  }

  @override
  bool shouldRepaint(_Waiting old) => true;
}
