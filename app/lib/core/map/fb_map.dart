import 'package:fambrella/core/map/drawn_map.dart';
import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/core/map/map_items.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

export 'package:fambrella/core/map/geo.dart';
export 'package:fambrella/core/map/map_items.dart';

/// What an [FbMapController] can do with the map it is attached to.
abstract interface class MapSurface {
  void move(MapCamera camera, {required bool animate});
}

/// Moves the map from outside and knows where it looks.
class FbMapController {
  MapSurface? _surface;
  MapCamera? _wanted;

  /// The point in the middle of the uncovered part, for choosing a place by moving the
  /// map under a fixed pin. Changes while the map moves, whoever moves it.
  final center = ValueNotifier<GeoPoint?>(null);

  /// How close the map looks. Changes together with [center], so that what lies above the
  /// map can keep its real size.
  final zoom = ValueNotifier<double?>(null);

  /// The map could not be loaded, so nobody can choose a point on it.
  final hasFailed = ValueNotifier(false);

  /// Also works before the map is ready.
  void move(MapCamera camera, {bool animate = true}) {
    _wanted = camera;
    _surface?.move(camera, animate: animate);
  }

  /// Only for map implementations.
  void attach(MapSurface surface) {
    _surface = surface;
    final wanted = _wanted;
    if (wanted != null) surface.move(wanted, animate: false);
  }

  /// Only for map implementations.
  void detach(MapSurface surface) {
    if (identical(_surface, surface)) _surface = null;
  }

  void dispose() {
    center.dispose();
    zoom.dispose();
    hasFailed.dispose();
  }
}

/// Everything a map implementation gets.
@immutable
class MapSetup {
  const MapSetup({
    required this.items,
    required this.camera,
    required this.padding,
    required this.gestures,
    this.controller,
    this.onTap,
    this.onLongPress,
    this.onMovedByHand,
  });

  final List<MapItem> items;
  final MapCamera camera;

  /// It changes when a sheet comes to rest somewhere else. Then the map goes on looking
  /// at the same thing in the new middle, unless a finger has moved it in the meantime.
  final EdgeInsets padding;
  final bool gestures;
  final FbMapController? controller;
  final ValueChanged<GeoPoint>? onTap;
  final ValueChanged<GeoPoint>? onLongPress;
  final VoidCallback? onMovedByHand;
}

/// Which map is drawn: MapLibre in the app, a drawing in tests and pictures.
final mapBuilderProvider = Provider<Widget Function(MapSetup setup)>(
  (ref) => DrawnMap.new,
);

/// The one map of the app, in the colours of the theme and the language of the person.
///
/// ```dart
/// FbMap(
///   camera: MapFit([for (final l in locations.items.values) l.at]),
///   items: [...],
///   padding: EdgeInsets.only(top: FbCanopy.heightOf(context), bottom: 180),
/// )
/// ```
class FbMap extends ConsumerWidget {
  const FbMap({
    required this.camera,
    required this.items,
    this.controller,
    this.padding = EdgeInsets.zero,
    this.gestures = true,
    this.onTap,
    this.onLongPress,
    this.onMovedByHand,
    super.key,
  });

  /// Where it looks at first. Later moves go through the [controller].
  final MapCamera camera;

  /// Drawn in this order: lines and circles first, people last.
  final List<MapItem> items;
  final FbMapController? controller;

  /// What covers the map: canopy, sheet. The camera looks at the middle of the rest,
  /// also when that changes. `FbMapPage` and `SheetCover` know it.
  final EdgeInsets padding;

  /// Off for a small map inside a page that scrolls.
  final bool gestures;
  final ValueChanged<GeoPoint>? onTap;
  final ValueChanged<GeoPoint>? onLongPress;

  /// The person has moved the map: stop following somebody.
  final VoidCallback? onMovedByHand;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Semantics(
    container: true,
    label: context.l10n.coreMap,
    // A map is never mirrored.
    child: Directionality(
      textDirection: TextDirection.ltr,
      child: ref.watch(mapBuilderProvider)(
        MapSetup(
          items: items,
          camera: camera,
          padding: padding,
          gestures: gestures,
          controller: controller,
          onTap: onTap,
          onLongPress: onLongPress,
          onMovedByHand: onMovedByHand,
        ),
      ),
    ),
  );
}
