import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';

/// Somebody under the umbrella, or the place that is kept free for them.
@immutable
class FbUmbrellaPlace {
  const FbUmbrellaPlace({
    required this.id,
    required this.name,
    required this.face,
    this.falls = false,
  });

  /// The empty ring with [name] below it, or only the ring.
  const FbUmbrellaPlace.free({required this.id, this.name = ''})
    : falls = false,
      face = _ring;

  final Object id;

  /// The first name. Empty while nobody has said it yet.
  final String name;

  /// Usually an `FbAvatar` of this size.
  final Widget Function(double size) face;

  /// Comes down from above into its ring, instead of growing in its place.
  final bool falls;

  static Widget _ring(double _) => const _Ring();

  /// Says only that there is room for more.
  bool get _isOrnament => name.isEmpty && face == _ring;
}

/// The umbrella of the first minutes: the cloth of `FbCanopy`, as wide as the phone and
/// hanging low. One umbrella leads through all of it. A page only says how it hangs
/// there; it comes from where the page before had it and goes back there. In the end it
/// goes up and is the canopy of home.
class FbUmbrella extends StatefulWidget {
  const FbUmbrella({
    required this.places,
    required this.lit,
    required this.edge,
    this.face = 72,
    this.opens = false,
    this.comesDown = false,
    this.hasArrow = true,
    super.key,
  }) : assert(lit >= 0 && lit < places.length, 'One panel is lit');

  /// Out of sight, above the phone. Every page of the first minutes without an umbrella
  /// carries it, so that the umbrella goes up when that page comes.
  const FbUmbrella.away({super.key})
    : places = const [null, null, null],
      lit = 1,
      edge = 0,
      face = 72,
      opens = false,
      comesDown = false,
      hasArrow = false;

  /// One for each panel, in reading direction. Null is plain cloth.
  final List<FbUmbrellaPlace?> places;

  /// The yellow panel.
  final int lit;

  /// How far down the tips hang, from the upper edge of the phone. Where large text needs
  /// the room, the umbrella gives way until only the clock and the people are left.
  final double edge;

  /// Diameter of the faces.
  final double face;

  /// Opens at the start of the app instead of coming from another page.
  final bool opens;

  /// Comes from above with everybody in it, on a page that had no umbrella until now.
  /// Whoever [FbUmbrellaPlace.falls] arrives after it.
  final bool comesDown;

  /// An arrow back may stand at its upper corner. Free places without a name give way.
  final bool hasArrow;

  /// How far the yellow panel hangs below the others.
  static const drop = 8.0;

  /// What the umbrella takes below [edge], with its round tips.
  static const _below = drop + 4;

  /// One hangs on the screen already, or did a moment ago. The canopy of home goes on
  /// from it and does not open a second time.
  static bool get isOpen => _FbUmbrellaState._seen != _Pose.away;

  /// How long it takes from one page to the next.
  static const move = Duration(milliseconds: 350);

  /// [edge] for a page with its words below: about half of the phone.
  static double low(BuildContext context) =>
      MediaQuery.sizeOf(context).height * 0.49;

  /// [edge] for a page with more to say. Leaves room for the clock and for large names.
  static double high(BuildContext context) =>
      196 +
      math.max(0, MediaQuery.paddingOf(context).top - 28) +
      20 * (context.textScale.clamp(1.0, 2.0) - 1);

  @override
  State<FbUmbrella> createState() => _FbUmbrellaState();
}

class _FbUmbrellaState extends State<FbUmbrella>
    with SingleTickerProviderStateMixin {
  /// Where the umbrella was seen last, on whatever page.
  static _Pose _seen = _Pose.away;
  static Set<Object> _seenFaces = const {};

  late final _change = AnimationController(
    vsync: this,
    duration: FbUmbrella.move,
    value: 1,
  );
  late _Pose _to = _Pose.of(widget);
  late _Pose _changeFrom = _to;

  /// What was seen before this page, for the pages after it.
  final _Pose _seenBefore = _seen;

  /// The page before this one.
  late final _Pose _pageFrom;
  late final Set<Object> _alreadyHere;
  Animation<double>? _page;

  @override
  void initState() {
    super.initState();
    if (widget.comesDown) {
      _pageFrom = _changeFrom = _Pose.away;
      _alreadyHere = {
        for (final place in widget.places)
          if (place != null && !place.falls) place.id,
      };
      unawaited(_change.forward(from: 0));
      return;
    }
    _pageFrom = _seen;
    _alreadyHere = _seenFaces;
    if (widget.opens && _seen == _Pose.away) {
      _changeFrom = _to.closed;
      _change
        ..duration = FbMotion.open
        ..forward(from: 0);
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _page = ModalRoute.of(context)?.animation;
    if (context.reduceMotion) _change.value = 1;
    _remember();
  }

  @override
  void didUpdateWidget(FbUmbrella oldWidget) {
    super.didUpdateWidget(oldWidget);
    final next = _Pose.of(widget);
    if (next != _to) {
      _changeFrom = _Pose.lerp(_changeFrom, _to, _ease(_change.value));
      _to = next;
      if (!context.reduceMotion) {
        _change
          ..duration = FbUmbrella.move
          ..forward(from: 0);
      }
    }
    _remember();
  }

  @override
  void dispose() {
    // The page below never had an umbrella, so none goes on from here.
    if (widget.comesDown && _seen == _to) _seen = _seenBefore;
    _change.dispose();
    super.dispose();
  }

  /// Also when somebody comes back here from the next page.
  void _remember() {
    if (!(ModalRoute.of(context)?.isCurrent ?? true)) return;
    _seen = _to;
    _seenFaces = {for (final place in widget.places) ?place?.id};
  }

  static double _ease(double t) => FbMotion.ease.transform(t.clamp(0.0, 1.0));

  /// How it hangs at this moment, when it may take [height] once it has arrived. On the
  /// way there it may still be lower.
  _Pose _now(double height) {
    final here = _Pose.lerp(
      _changeFrom,
      _to.fitting(height),
      _ease(_change.value),
    );
    final page = context.reduceMotion ? 1.0 : _page?.value ?? 1.0;
    // The words change first, then the umbrella moves.
    final t = _ease(const Interval(0.1, 1).transform(page.clamp(0.0, 1.0)));
    return _Pose.lerp(_pageFrom, here, t);
  }

  /// One size for all names. They grow with the text of the phone until the longest one
  /// fills its panel, because side by side a whole name helps more than a large one.
  TextScaler _names(BuildContext context) {
    final style = context.type.label;
    final panel = MediaQuery.sizeOf(context).width / widget.places.length;
    var longest = 1.0;
    for (final place in widget.places) {
      if (place == null || place.name.isEmpty) continue;
      final name = TextPainter(
        text: TextSpan(text: place.name, style: style),
        textDirection: Directionality.of(context),
        maxLines: 1,
      )..layout();
      longest = math.max(longest, name.width);
      name.dispose();
    }
    return MediaQuery.textScalerOf(context).clamp(
      maxScaleFactor: math.max(
        _smallestName / style.fontSize!,
        (panel - _Places.beside) / longest,
      ),
    );
  }

  static const _smallestName = 11.0;

  /// With this much of it the faces still hang below the clock.
  double _leastEdge(BuildContext context, TextScaler names) {
    final clock = MediaQuery.paddingOf(context).top;
    if (widget.places.every((place) => place == null)) {
      return clock + (context.textScale > 1.5 ? 104 : 144);
    }
    final name = names.scale(20);
    return clock + 4 + widget.face + _Person.gap + name + _Places.gap + 24;
  }

  /// Until it has arrived, a face has the size of the page before.
  double _faceScale() => _now(double.infinity).face / widget.face;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final rtl = Directionality.of(context) == TextDirection.rtl;
    final moving = Listenable.merge([_change, ?_page]);
    final names = _names(context);
    final around = _to.edge == 0
        ? null
        : CustomMultiChildLayout(
            delegate: _Places(
              pose: _now,
              ids: [
                for (final (i, place) in widget.places.indexed)
                  if (place != null)
                    (place.id, i - widget.lit, isOrnament: place._isOrnament),
              ],
              height: _to.edge,
              least: math.min(_leastEdge(context, names), _to.edge),
              arrow: widget.hasArrow
                  ? MediaQuery.paddingOf(context).top + 44
                  : 0,
              rtl: rtl,
              relayout: moving,
            ),
            children: [
              for (final (i, place) in widget.places.indexed)
                if (place != null)
                  LayoutId(
                    id: place.id,
                    child: _Person(
                      key: ValueKey(place.id),
                      place: place,
                      size: widget.face,
                      isHere: _alreadyHere.contains(place.id),
                      scale: _faceScale,
                      moving: moving,
                      color: i == widget.lit ? c.onSun : c.onCanopy,
                      textScaler: names,
                    ),
                  ),
            ],
          );
    return IgnorePointer(
      ignoring: _to.edge == 0,
      child: CustomPaint(
        painter: _Cloth(
          pose: _now,
          canopy: c.canopy,
          line: c.onCanopy.withValues(alpha: 0.16),
          sun: c.sun,
          rtl: rtl,
          repaint: moving,
        ),
        child: around ?? const SizedBox.expand(),
      ),
    );
  }
}

/// How the umbrella hangs. Everything counts from the yellow panel, so that it may move
/// and the panels may become narrower.
@immutable
class _Pose {
  const _Pose({
    required this.edge,
    required this.panel,
    required this.middle,
    required this.lean,
    required this.face,
    this.spread = 1,
    this.glow = 1,
  });

  factory _Pose.of(FbUmbrella umbrella) {
    final count = umbrella.places.length;
    return _Pose(
      edge: umbrella.edge,
      panel: 1 / count,
      middle: (umbrella.lit + 0.5) / count,
      // The higher the umbrella hangs, the less of its ribs one sees.
      lean: umbrella.edge < 280 ? 0.3 : 0.55,
      face: umbrella.face,
    );
  }

  static const away = _Pose(
    edge: 0,
    panel: 1 / 3,
    middle: 0.5,
    lean: 0.3,
    face: 72,
  );

  final double edge;

  /// Width of a panel, as a part of the width of the phone.
  final double panel;

  /// Middle of the yellow panel, in the same measure from the side where reading starts.
  final double middle;

  /// How much the ribs lean to the middle at the top.
  final double lean;
  final double face;

  /// 1 when open; the ribs lie close together before.
  final double spread;

  /// From cloth to yellow.
  final double glow;

  /// Before it opens at the start of the app.
  _Pose get closed => _Pose(
    edge: edge * 0.5,
    panel: panel,
    middle: middle,
    lean: 0.9,
    face: face,
    spread: 0.2,
    glow: 0,
  );

  static _Pose lerp(_Pose a, _Pose b, double t) {
    if (t <= 0) return a;
    if (t >= 1) return b;
    double mix(double x, double y) => x + (y - x) * t;
    // An umbrella that comes from above or leaves only goes straight up and down.
    final shape = a.edge == 0
        ? b
        : b.edge == 0
        ? a
        : null;
    return _Pose(
      edge: mix(a.edge, b.edge),
      panel: shape?.panel ?? mix(a.panel, b.panel),
      middle: shape?.middle ?? mix(a.middle, b.middle),
      lean: shape?.lean ?? mix(a.lean, b.lean),
      face: shape?.face ?? mix(a.face, b.face),
      spread: mix(a.spread, b.spread),
      glow: a.glow == b.glow
          ? a.glow
          : mix(a.glow, b.glow) * const Interval(0.4, 1).transform(t),
    );
  }

  _Pose fitting(double height) {
    final most = math.max(0, height - FbUmbrella._below).toDouble();
    if (edge <= most) return this;
    return _Pose(
      edge: most,
      panel: panel,
      middle: middle,
      lean: lean,
      face: face,
      spread: spread,
      glow: glow,
    );
  }

  /// How deep the arches are cut.
  double depth(double width) => math.min(24, width * panel * 0.18);

  @override
  bool operator ==(Object other) =>
      other is _Pose &&
      edge == other.edge &&
      panel == other.panel &&
      middle == other.middle &&
      lean == other.lean &&
      face == other.face &&
      spread == other.spread &&
      glow == other.glow;

  @override
  int get hashCode =>
      Object.hash(edge, panel, middle, lean, face, spread, glow);
}

class _Cloth extends CustomPainter {
  const _Cloth({
    required this.pose,
    required this.canopy,
    required this.line,
    required this.sun,
    required this.rtl,
    required super.repaint,
  });

  final _Pose Function(double height) pose;
  final Color canopy;
  final Color line;
  final Color sun;
  final bool rtl;

  /// The tips are a little round, like cloth.
  static const _softness = 2.5;
  static const _steps = 20;

  @override
  void paint(Canvas canvas, Size size) {
    final p = pose(size.height);
    if (p.edge <= 0) return;
    final width = size.width * p.panel;
    final depth = p.depth(size.width);

    /// Seam [i] is where panel [i] begins; the yellow panel is number 0.
    double seam(int i) {
      final x = size.width * p.middle + (i - 0.5) * width;
      return rtl ? size.width - x : x;
    }

    double at(int i, double y) {
      final up = math.max(0, 1 - y / p.edge);
      final middle = size.width / 2;
      return middle + (seam(i) - middle) * (1 - p.lean * up * up) * p.spread;
    }

    void rib(Path path, int i, {required bool down}) {
      for (var s = 0; s <= _steps; s++) {
        final y = p.edge * (down ? s : _steps - s) / _steps;
        path.lineTo(at(i, y), y);
      }
    }

    Path panel(int i, double low) {
      final first = rtl ? i + 1 : i;
      final last = rtl ? i : i + 1;
      final left = at(first, p.edge);
      final right = at(last, p.edge);
      final half = (right - left) / 2;
      final radius = (half * half + depth * depth) / (2 * depth);
      final path = Path()..moveTo(at(first, 0), -2);
      rib(path, first, down: true);
      path
        ..lineTo(left, p.edge + low)
        ..arcToPoint(
          Offset(right, p.edge + low),
          radius: Radius.circular(radius),
        );
      rib(path, last, down: false);
      return path..close();
    }

    void cloth(Path path, Color color) => canvas
      ..drawPath(path, Paint()..color = color)
      ..drawPath(
        path,
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = _softness
          ..strokeJoin = StrokeJoin.round,
      );

    // The ribs lie closer together at the top, so more panels reach into the picture.
    final reach = p.spread < 1
        ? 4
        : (0.5 / (p.panel * (1 - p.lean))).ceil() + 1;
    final band = Path();
    for (var i = -reach; i <= reach; i++) {
      band.addPath(panel(i, 0), Offset.zero);
    }
    cloth(band, canopy);
    final ribs = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1
      ..color = line;
    for (var i = -reach; i <= reach + 1; i++) {
      final path = Path()..moveTo(at(i, 0), 0);
      rib(path, i, down: true);
      canvas.drawPath(path, ribs);
    }
    if (p.glow > 0) {
      cloth(
        panel(0, FbUmbrella.drop * p.glow),
        Color.lerp(canopy, sun, p.glow)!,
      );
    }
  }

  @override
  bool shouldRepaint(_Cloth old) => true;

  /// The cloth is only to look at: whatever lies below it can be pressed.
  @override
  bool hitTest(Offset position) => false;
}

/// Hangs the people into the middle of their panels, just above the arch.
class _Places extends MultiChildLayoutDelegate {
  _Places({
    required this.pose,
    required this.ids,
    required this.height,
    required this.least,
    required this.arrow,
    required this.rtl,
    required super.relayout,
  });

  /// Between the names and the arch.
  static const gap = 16.0;

  /// What a name leaves free of its panel.
  static const beside = 8.0;

  final _Pose Function(double height) pose;

  /// Everybody, and how many panels they hang away from the yellow one.
  final List<(Object, int, {bool isOrnament})> ids;
  final double height;
  final double least;

  /// Where the arrow back ends.
  final double arrow;
  final bool rtl;

  @override
  Size getSize(BoxConstraints constraints) => constraints.constrain(
    Size(
      constraints.maxWidth,
      constraints.hasBoundedHeight
          ? constraints.maxHeight
          : least + FbUmbrella._below,
    ),
  );

  @override
  void performLayout(Size size) {
    final p = pose(size.height);
    final panel = size.width * p.panel;
    for (final (id, away, :isOrnament) in ids) {
      final box = layoutChild(id, BoxConstraints(maxWidth: panel - beside));
      final x = size.width * p.middle + away * panel;
      final low = p.edge - p.depth(size.width) - gap;
      var top = low - box.height + (away == 0 ? FbUmbrella.drop * p.glow : 0);
      // An empty ring that would touch the arrow is pulled up and out of sight.
      if (isOrnament && top < arrow) top -= (arrow - top) * 100;
      positionChild(
        id,
        Offset((rtl ? size.width - x : x) - box.width / 2, top),
      );
    }
  }

  @override
  bool shouldRelayout(_Places old) => true;
}

/// A face with the name below. Whoever is new comes in softly.
class _Person extends StatefulWidget {
  const _Person({
    required this.place,
    required this.size,
    required this.isHere,
    required this.scale,
    required this.moving,
    required this.color,
    required this.textScaler,
    super.key,
  });

  /// Between a face and its name.
  static const gap = 8.0;

  final FbUmbrellaPlace place;
  final double size;
  final bool isHere;
  final double Function() scale;
  final Listenable moving;
  final Color color;
  final TextScaler textScaler;

  @override
  State<_Person> createState() => _PersonState();
}

class _PersonState extends State<_Person> with SingleTickerProviderStateMixin {
  late final _in = AnimationController.unbounded(vsync: this, value: 1);
  bool _started = false;
  Timer? _wait;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    if (widget.isHere || context.reduceMotion) return;
    _in.value = 0;
    // The umbrella arrives first, then the people do.
    _wait = Timer(FbUmbrella.move * 0.6, () {
      _in.animateWith(SpringSimulation(FbMotion.spring, 0, 1, 0));
    });
  }

  @override
  void dispose() {
    _wait?.cancel();
    _in.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final place = widget.place;
    final face = SizedBox.square(
      dimension: widget.size,
      child: place.face(widget.size),
    );
    return AnimatedBuilder(
      animation: Listenable.merge([_in, widget.moving]),
      builder: (context, child) => Opacity(
        opacity: place.falls ? 1 : (_in.value * 2).clamp(0.0, 1.0),
        child: Transform.scale(
          scale: widget.scale() * (place.falls ? 1 : 0.6 + 0.4 * _in.value),
          alignment: Alignment.bottomCenter,
          child: child,
        ),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (place.falls) _fallen(face) else face,
          const SizedBox(height: _Person.gap),
          Text(
            place.name,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            textDirection: directionOf(place.name, Directionality.of(context)),
            textScaler: widget.textScaler,
            style: context.type.label.tinted(widget.color),
          ),
        ],
      ),
    );
  }

  /// The ring keeps the place until the face lies in it.
  Widget _fallen(Widget face) => AnimatedBuilder(
    animation: _in,
    builder: (context, child) => Stack(
      clipBehavior: Clip.none,
      children: [
        if (_in.value < 1) const Positioned.fill(child: _Ring()),
        Opacity(
          opacity: (_in.value * 2).clamp(0.0, 1.0),
          child: Transform.translate(
            offset: Offset(0, (_in.value - 1) * widget.size * 1.6),
            child: child,
          ),
        ),
      ],
    ),
    child: face,
  );
}

class _Ring extends StatelessWidget {
  const _Ring();

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      border: Border.all(
        color: context.colors.onCanopy.withValues(alpha: 0.56),
        width: 1.5,
      ),
    ),
  );
}
