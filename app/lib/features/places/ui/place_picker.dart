import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/places/data/place_size.dart';
import 'package:fambrella/features/places/ui/place_mark.dart';
import 'package:fambrella/features/places/ui/size_slider.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';
import 'package:flutter/services.dart';

/// Where is it? The map moves below a pin that stands still, and the ring around the
/// pin is the size of the place.
class PlacePicker extends ConsumerStatefulWidget {
  const PlacePicker({
    required this.icon,
    required this.title,
    required this.action,
    required this.onChosen,
    this.sizeWords,
    this.at,
    this.metres = PlaceSize.usual,
    this.trailing,
    this.onBack,
    this.arrival = kAlwaysCompleteAnimation,
    this.start,
    super.key,
  });

  final IconData icon;

  /// The question, or the name while it can be changed.
  final Widget title;
  final String action;

  /// An [ApiError] is shown, and the person can try again. Null while something else is
  /// missing.
  final Future<void> Function(GeoPoint at, double metres)? onChosen;

  /// What the ring means: "150 m çevresi okul sayılır". Without it only a point is
  /// chosen, and there is neither a ring nor a slider.
  final String Function(String distance)? sizeWords;

  /// Where it is so far. Something new begins where the person is.
  final GeoPoint? at;
  final double metres;
  final Widget? trailing;
  final VoidCallback? onBack;

  /// From the page before (0) to this one (1), and where the ring stood there.
  final Animation<double> arrival;
  final RingStart? start;

  @override
  ConsumerState<PlacePicker> createState() => _PlacePickerState();
}

class _PlacePickerState extends ConsumerState<PlacePicker>
    with SingleTickerProviderStateMixin {
  final _map = FbMapController();
  late final _lift = AnimationController.unbounded(vsync: this);
  late final MapCamera _first;
  late double _metres = widget.metres;

  /// The face of the person who uses this phone.
  GeoPoint? _me;

  /// Without a map: the point is not looked for, it is known.
  late GeoPoint? _known = widget.at;

  /// Nobody has moved the map so far, so it may still follow a better position.
  late bool _mayFollow = widget.at == null;

  GeoPoint? _center;

  /// What the pin points at, on the screen.
  Offset _middle = Offset.zero;

  /// Where the last move of ours leads, as long as no finger has changed it.
  MapAt? _goal;

  int _fingers = 0;
  bool _isUp = false;
  Timer? _rest;
  bool _isSearching = false;
  bool _isSaving = false;

  /// So long nothing moves before the pin comes down.
  static const _pause = Duration(milliseconds: 140);

  @override
  void initState() {
    super.initState();
    _me = _myPlace(ref.read(locationsProvider));
    _first = _firstCamera();
    _map.center.addListener(_onCenter);
    unawaited(_lookForMe());
  }

  @override
  void dispose() {
    _rest?.cancel();
    _map.center.removeListener(_onCenter);
    _map.dispose();
    _lift.dispose();
    super.dispose();
  }

  // Where to look

  MapCamera _firstCamera() {
    if (widget.at ?? _me case final at?) return _closeTo(at);
    final home = ref
        .read(placesProvider)
        .valueOrNull
        ?.value
        .firstWhereOrNull((place) => place.kind == PlaceKind.home);
    if (home != null) return MapAt(home.at, zoom: 13);
    final everybody = ref.read(locationsProvider).valueOrNull?.value.items;
    return everybody == null || everybody.isEmpty
        ? const MapAt.farOut()
        : MapFit([for (final one in everybody.values) one.at], maxZoom: 13);
  }

  MapAt _closeTo(GeoPoint at) =>
      MapAt(at, zoom: PlaceSize.zoomFor(_metres, at.lat));

  double? get _zoom => _goal?.zoom ?? _map.zoom.value;

  void _move(GeoPoint at, double zoom) =>
      _map.move(_goal = MapAt(at, zoom: zoom));

  void _goTo(GeoPoint at) {
    final zoom = _zoom;
    final isClose =
        zoom != null && PlaceSize.zoomAfter(_metres, at.lat, zoom) == null;
    _move(at, isClose ? zoom : PlaceSize.zoomFor(_metres, at.lat));
  }

  // The pin

  void _onCenter() {
    final center = _map.center.value;
    final before = _center;
    _center = center;
    final zoom = _map.zoom.value;
    if (center == null || before == null || zoom == null) return;
    // Closer and farther is not elsewhere.
    final pixel = Mercator.metresPerPixel(center.lat, zoom);
    if (before.distanceTo(center) < pixel) return;
    if (!_isUp) {
      _isUp = true;
      if (!context.reduceMotion) {
        unawaited(_lift.animateTo(1, duration: _pause, curve: FbMotion.ease));
      }
    }
    _landSoon();
  }

  void _landSoon() {
    _rest?.cancel();
    _rest = Timer(_pause, () {
      // A finger may rest on the map and go on later.
      if (_fingers > 0) return;
      _isUp = false;
      // Not when the map has only found the person by itself.
      if (!_mayFollow) unawaited(HapticFeedback.selectionClick());
      if (context.reduceMotion) return;
      _lift.animateWith(SpringSimulation(FbMotion.spring, _lift.value, 0, 0));
    });
  }

  void _onFingers(int change) {
    _fingers += change;
    if (_fingers == 0 && _isUp) _landSoon();
  }

  void _onMovedByHand() {
    _mayFollow = false;
    _goal = null;
  }

  void _onTap(GeoPoint at) {
    _mayFollow = false;
    if (_zoom case final zoom?) _move(at, zoom);
  }

  // The size

  void _resize(double metres) {
    setState(() => _metres = metres);
    final at = _chosen;
    final zoom = _zoom;
    if (at == null || zoom == null) return;
    if (PlaceSize.zoomAfter(metres, at.lat, zoom) case final next?) {
      _move(at, next);
    }
  }

  double? _radius(double metres) {
    if (widget.sizeWords == null) return null;
    final at = _map.center.value;
    final zoom = _map.zoom.value;
    return at == null || zoom == null || _map.hasFailed.value
        ? PlaceSize.radius
        : PlaceSize.pixels(metres, at.lat, zoom);
  }

  // "Buradayım"

  GeoPoint? _myPlace(AsyncValue<Cached<Locations>> locations) {
    final id = ref.read(familyNowProvider)?.myId;
    return id == null ? null : locations.valueOrNull?.value[id]?.at;
  }

  void _found(GeoPoint me) {
    if (me == _me) return;
    setState(() => _me = me);
    if (_mayFollow) _goTo(me);
  }

  /// What the phone itself finds is newer than what the family has seen last.
  void _onLocations(_, AsyncValue<Cached<Locations>> now) {
    if (_me != null) return;
    if (_myPlace(now) case final me?) _found(me);
  }

  Future<bool> _mayLook() async {
    var mayLook = false;
    await quietly(() async {
      final guards = await ref.read(fbCoreProvider).protection();
      mayLook = guards[Guard.location] != GuardState.missing;
    });
    return mayLook;
  }

  /// Without asking for anything.
  Future<bool> _lookForMe() async {
    if (!await _mayLook()) return false;
    LocPoint? found;
    await quietly(
      () async => found = await ref.read(fbLocationProvider).current(),
    );
    if (found case final found? when mounted) {
      _found(GeoPoint(found.lat, found.lng));
      return true;
    }
    return false;
  }

  Future<void> _hereIAm() async {
    setState(() => _isSearching = true);
    // The answer of that page is about the position at any time. Here the one while the
    // app is open is enough.
    if (!await _mayLook() && mounted && context.isInFront) {
      await context.push<bool>(Links.locationDisclosure);
    }
    final isFound = mounted && await _mayLook() && await _lookForMe();
    if (!mounted) return;
    setState(() => _isSearching = false);
    if (_me case final me? when isFound) {
      _mayFollow = false;
      setState(() => _known = me);
      _goTo(me);
    } else {
      showFbToast(context, context.l10n.placesNoPosition);
    }
  }

  // "Burası"

  GeoPoint? get _chosen => _map.hasFailed.value
      ? _known
      : _goal?.point ?? _map.center.value ?? _known;

  Future<void> _choose() async {
    final at = _chosen;
    final zoom = _zoom;
    if (at == null) return;
    if (!_map.hasFailed.value &&
        zoom != null &&
        PlaceSize.isTooFarAway(_metres, at.lat, zoom)) {
      // First one has to see what one says yes to.
      _move(at, PlaceSize.zoomFor(_metres, at.lat));
      return;
    }
    setState(() => _isSaving = true);
    try {
      await widget.onChosen?.call(at, _metres);
    } on ApiError catch (error) {
      if (mounted) showFbToast(context, error.text(context.l10n));
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(locationsProvider, _onLocations);
    final me = ref.watch(meProvider);
    final page = FbMapPage.panel(
      onBack: widget.onBack,
      trailing: widget.trailing,
      map: (padding) => _mapWithPin(padding, me),
      panel: _panel(context),
    );
    final start = widget.start;
    return Stack(
      fit: StackFit.expand,
      children: [
        FadeTransition(opacity: widget.arrival, child: page),
        // Above the page, because the page is still fading in below it.
        if (start != null)
          IgnorePointer(
            child: CustomPaint(
              painter: RingFlight(
                colors: context.colors,
                type: context.type,
                icon: widget.icon,
                start: start,
                goal: () => (_middle, _radius(_metres) ?? PlaceSize.radius),
                way: widget.arrival,
              ),
            ),
          ),
      ],
    );
  }

  Widget _mapWithPin(EdgeInsets padding, Member? me) {
    final at = _me;
    return Stack(
      fit: StackFit.expand,
      children: [
        AbsorbPointer(
          absorbing: _isSaving,
          child: Listener(
            onPointerDown: (_) => _onFingers(1),
            onPointerUp: (_) => _onFingers(-1),
            onPointerCancel: (_) => _onFingers(-1),
            child: FbMap(
              controller: _map,
              camera: _first,
              padding: padding,
              onTap: _onTap,
              onMovedByHand: _onMovedByHand,
              items: [
                if (me != null && at != null)
                  MapPerson(
                    id: 'person-${me.id}',
                    at: at,
                    name: me.firstName,
                    colorIndex: me.colorIndex,
                    photoUrl: me.photoUrl,
                  ),
              ],
            ),
          ),
        ),
        _overTheMap(padding),
      ],
    );
  }

  /// What depends on where the map looks.
  Widget _overTheMap(EdgeInsets padding) => ListenableBuilder(
    listenable: Listenable.merge([_map.center, _map.hasFailed]),
    builder: (context, _) {
      final chosen = _chosen;
      final me = _me;
      final isHere =
          me != null && chosen != null && chosen.distanceTo(me) < _sameSpot;
      final hereButton = _HereButton(
        isShown: !isHere,
        isSearching: _isSearching,
        onPressed: _isSaving ? null : _hereIAm,
      );
      if (_map.hasFailed.value && chosen == null) {
        return _withoutMap(context, padding, hereButton);
      }
      return Stack(
        fit: StackFit.expand,
        children: [
          IgnorePointer(child: _pin(context, padding)),
          PositionedDirectional(
            end: FbSpace.margin,
            bottom: padding.bottom + FbSpace.x4,
            child: hereButton,
          ),
        ],
      );
    },
  );

  /// The sentence speaks of the button, so the button stands below it. If large text
  /// leaves too little room for both, the sentence scrolls.
  Widget _withoutMap(BuildContext context, EdgeInsets padding, Widget button) =>
      Padding(
        padding: padding.copyWith(
          left: FbSpace.margin,
          right: FbSpace.margin,
          bottom: padding.bottom + FbSpace.x4,
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          spacing: FbSpace.x4,
          children: [
            Flexible(
              child: FbFadingEnd(
                child: SingleChildScrollView(
                  child: FbWholeWords(
                    balanced: true,
                    child: Text(
                      context.l10n.placesMapFailed,
                      textAlign: TextAlign.center,
                      style: context.type.body.tinted(context.colors.inkSoft),
                    ),
                  ),
                ),
              ),
            ),
            button,
          ],
        ),
      );

  /// Closer than this the pin stands on the face already.
  static const _sameSpot = 12.0;

  Widget _pin(BuildContext context, EdgeInsets padding) =>
      TweenAnimationBuilder<double>(
        tween: Tween(end: _metres),
        duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
        builder: (context, metres, _) => LayoutBuilder(
          builder: (context, space) {
            _middle = padding.deflateRect(Offset.zero & space.biggest).center;
            return CustomPaint(
              painter: PlaceMark(
                colors: context.colors,
                icon: widget.icon,
                middle: _middle,
                radius: () => _radius(metres),
                lift: _lift,
                isFlying: () =>
                    widget.start != null && widget.arrival.value < 1,
                repaint: Listenable.merge([_lift, _map.zoom, widget.arrival]),
              ),
            );
          },
        ),
      );

  Widget _panel(BuildContext context) => FbMapPanel(
    bottom: [
      Padding(
        padding: FbSpace.page,
        child: ListenableBuilder(
          listenable: Listenable.merge([_map.center, _map.hasFailed]),
          builder: (context, _) => FbButton(
            widget.action,
            busy: _isSaving,
            onPressed: _chosen == null || widget.onChosen == null
                ? null
                : _choose,
          ),
        ),
      ),
    ],
    children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
        child: widget.title,
      ),
      if (widget.sizeWords case final words?) ...[
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
          child: Text(
            words(context.format.distance(_metres)),
            style: context.type.body.tabular.tinted(context.colors.inkSoft),
          ),
        ),
        SizeSlider(metres: _metres, onChanged: _isSaving ? null : _resize),
      ],
      const SizedBox(height: FbSpace.x4),
    ],
  );
}

/// Brings the pin to one's own face, and is gone while it stands there.
class _HereButton extends StatelessWidget {
  const _HereButton({
    required this.isShown,
    required this.isSearching,
    required this.onPressed,
  });

  final bool isShown;
  final bool isSearching;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return IgnorePointer(
      ignoring: !isShown,
      child: AnimatedOpacity(
        opacity: isShown ? 1 : 0,
        duration: FbMotion.fast,
        child: ExcludeSemantics(
          excluding: !isShown,
          child: Semantics(
            button: true,
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: FbRadius.buttonAll,
                boxShadow: [fbShadow(context)],
              ),
              child: FbTap(
                onTap: isSearching ? null : onPressed,
                // On the dark map `card` is hardly to be seen.
                color: c.isDark ? c.line : c.card,
                borderRadius: FbRadius.buttonAll,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: FbSize.touch),
                  child: Padding(
                    padding: const EdgeInsetsDirectional.fromSTEB(14, 8, 18, 8),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      spacing: FbSpace.x2,
                      children: [
                        if (isSearching)
                          const FbSpinner()
                        else
                          const Icon(FbIcons.crosshairSimple, size: 20),
                        Text(
                          context.l10n.placesImHere,
                          style: context.type.label,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
