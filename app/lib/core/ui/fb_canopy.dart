import 'dart:math' as math;

import 'package:collection/collection.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:fambrella/core/ui/fb_measure.dart';
import 'package:fambrella/core/ui/fb_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';
import 'package:flutter/services.dart';

/// One panel of the umbrella.
@immutable
class FbCanopyPerson {
  const FbCanopyPerson({
    required this.id,
    required this.name,
    required this.colorIndex,
    this.photoUrl,
    this.state = FbPersonState.ok,
    this.spoken,
  }) : isInvited = false;

  /// Somebody who has not come yet. Their place is kept: a ring with their letter.
  const FbCanopyPerson.invited({
    required this.id,
    required this.name,
    this.spoken,
  }) : colorIndex = 0,
       photoUrl = null,
       state = FbPersonState.ok,
       isInvited = true;

  final String id;

  /// The whole name. A panel that is too narrow for it shows the first word.
  final String name;
  final int colorIndex;
  final String? photoUrl;
  final FbPersonState state;

  /// More for screen readers: "At home for 2 hours. Battery 64%".
  final String? spoken;
  final bool isInvited;
}

/// The family as an umbrella over the map: one panel each, one of them lit.
///
/// Lies at the very top of the screen, behind the clock. The umbrella turns until the
/// lit panel hangs in the middle, above its person on the map; beyond the first and the
/// last person hangs plain cloth. With nobody lit it starts with the first person. It
/// can be turned by hand as well, and turns to whoever gets into danger.
class FbCanopy extends StatefulWidget {
  const FbCanopy({
    required this.people,
    required this.selectedId,
    required this.onSelected,
    this.onInvite,
    this.opening,
    super.key,
  });

  final List<FbCanopyPerson> people;
  final String? selectedId;
  final ValueChanged<String> onSelected;

  /// Adds the outlined "+" panel at the end.
  final VoidCallback? onInvite;

  /// From 0 to 1 while the umbrella opens at launch.
  final Animation<double>? opening;

  /// Space the canopy takes without the clock of the phone, for normal text size.
  static double heightOf(BuildContext context) =>
      MediaQuery.paddingOf(context).top +
      _Metrics.of(context).body +
      _Metrics.maxDepth +
      _Metrics.drop;

  @override
  State<FbCanopy> createState() => _FbCanopyState();
}

class _Metrics {
  const _Metrics._(this.scale);

  factory _Metrics.of(BuildContext context) =>
      _Metrics._(context.textScale.clamp(1.0, 2.0));

  final double scale;

  static const topGap = 8.0;
  static const avatar = 48.0;
  static const nameGap = 6.0;

  /// Between a name and the seams.
  static const nameSide = 4.0;
  static const bottomGap = 5.0;

  /// How far a lit panel comes down.
  static const drop = 8.0;
  static const maxDepth = 18.0;

  /// The tips are a little round, like cloth.
  static const softness = 2.5;

  double get nameLine => 20 * scale;

  /// From below the clock to the top of the arches: names never touch them.
  double get body => topGap + avatar + nameGap + nameLine + bottomGap;

  /// Four and a half panels on a small phone. Very large names get more room.
  double get panel => 80 * math.max(1, scale / 1.3);

  /// So that one person alone is still a panel and not a wall. Two share a phone.
  static double widest(double view) => (view / 2).clamp(200.0, 240.0);
}

class _FbCanopyState extends State<FbCanopy> with TickerProviderStateMixin {
  /// Where the umbrella stands when it is first drawn depends on the screen.
  late final _scroll = ScrollController(
    initialScrollOffset: _place(null),
    keepScrollOffset: false,
  );
  late CanopyGeometry _geometry;
  bool _isDrawn = false;
  final _panels = <String, _PanelMotion>{};
  late final _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1000),
  );

  bool get _hasEmergency =>
      widget.people.any((p) => p.state == FbPersonState.sos);

  @override
  void initState() {
    super.initState();
    _syncPanels(animate: false);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncPulse();
  }

  @override
  void didUpdateWidget(FbCanopy oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncPanels(animate: true);
    _syncPulse();
    final before = oldWidget.people.indexWhere((p) => p.id == _middle);
    final wereInDanger = _inDanger(oldWidget);
    final areInDanger = _inDanger(widget);
    final found = areInDanger.whereNot(wereInDanger.contains).firstOrNull;
    if (found != null) {
      _middle = found;
    } else if (widget.selectedId != oldWidget.selectedId ||
        wereInDanger.isNotEmpty && areInDanger.isEmpty) {
      _middle = widget.selectedId;
    }
    if (_middleIndex != before) _turn();
  }

  @override
  void dispose() {
    for (final panel in _panels.values) {
      panel.dispose();
    }
    _pulse.dispose();
    if (_isDrawn) _scroll.dispose();
    super.dispose();
  }

  void _syncPanels({required bool animate}) {
    final ids = {for (final person in widget.people) person.id};
    _panels.removeWhere((id, motion) {
      if (ids.contains(id)) return false;
      motion.dispose();
      return true;
    });
    for (final person in widget.people) {
      final lit = person.id == widget.selectedId;
      final motion = _panels[person.id] ??= _PanelMotion(this, lit: lit);
      motion.light(
        on: lit,
        animate: animate,
        spring: animate && !context.reduceMotionOrFalse,
      );
    }
  }

  void _syncPulse() {
    if (_hasEmergency && !context.reduceMotion) {
      if (!_pulse.isAnimating) _pulse.repeat(reverse: true);
    } else {
      _pulse
        ..stop()
        ..value = 0;
    }
  }

  /// Who stands in the middle: the lit person, and whoever gets into danger until somebody
  /// is chosen.
  late String? _middle = _inDanger(widget).firstOrNull ?? widget.selectedId;

  int get _middleIndex => widget.people.indexWhere((p) => p.id == _middle);

  static Iterable<String> _inDanger(FbCanopy canopy) =>
      canopy.people.where((p) => p.state == FbPersonState.sos).map((p) => p.id);

  /// How far the umbrella can be turned: every panel can come to the middle. With nobody
  /// there it ends at the first and the last person.
  (double, double) _range() {
    final g = _geometry;
    final last = (g.count - 1) * g.panel;
    if (_middleIndex >= 0) return (0, last);
    final more = g.count * g.panel - g.view;
    return more < 0 ? (last / 2, last / 2) : (g.lead, g.lead + more);
  }

  /// Where the umbrella belongs, starting from where it stands [now].
  double _place(double? now) {
    final middle = _middleIndex;
    if (middle >= 0) return middle * _geometry.panel;
    final (from, to) = _range();
    return (now ?? from).clamp(from, to);
  }

  void _turn({bool animate = true}) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients) return;
      final target = _place(_scroll.offset);
      if ((target - _scroll.offset).abs() < 0.5) {
        // Fewer panels can move it during the layout, which tells nobody: the names
        // would keep the lean of the old place.
        setState(() {});
        return;
      }
      if (!animate || context.reduceMotion) {
        _scroll.jumpTo(target);
      } else {
        _scroll.animateTo(
          target,
          duration: FbMotion.turn,
          curve: Curves.easeInOutCubic,
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final metrics = _Metrics.of(context);
    final top = MediaQuery.paddingOf(context).top;
    final height =
        top +
        metrics.body +
        _Metrics.maxDepth +
        _Metrics.drop +
        _Metrics.softness;
    final rtl = Directionality.of(context) == TextDirection.rtl;
    final count = widget.people.length + (widget.onInvite == null ? 0 : 1);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: fbSystemBars(context, darkBehind: true),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final view = constraints.maxWidth;
          final width = _fit(view, count, metrics.panel);
          final geometry = CanopyGeometry(
            view: view,
            panel: width,
            count: count,
            top: top + metrics.body,
            rtl: rtl,
            clock: top,
          );
          // Another person or another screen: whoever is in the middle stays there.
          if (_isDrawn && geometry != _geometry) {
            _turn(animate: geometry.view == _geometry.view);
          }
          _geometry = geometry;
          _isDrawn = true;
          final repaint = Listenable.merge([
            _scroll,
            _pulse,
            ?widget.opening,
            for (final panel in _panels.values) panel.listenable,
          ]);
          final names = namesThatFit(
            context,
            [for (final person in widget.people) person.name],
            width: width - 2 * _Metrics.nameSide,
            style: context.type.caption,
          );
          return SizedBox(
            height: height,
            child: CustomPaint(
              painter: _CanopyPainter(
                geometry: geometry,
                offset: () => _scroll.offset,
                opening: () => widget.opening?.value ?? 1,
                panels: [
                  for (final person in widget.people)
                    _PanelPaint(
                      motion: _panels[person.id]!,
                      emergency: person.state == FbPersonState.sos,
                    ),
                ],
                pulse: _pulse,
                colors: c,
                repaint: repaint,
              ),
              child: ScrollConfiguration(
                behavior: const _NoGlow(),
                child: SingleChildScrollView(
                  controller: _scroll,
                  scrollDirection: Axis.horizontal,
                  physics: _TurningPhysics(_range),
                  padding: EdgeInsets.symmetric(horizontal: geometry.lead),
                  child: Semantics(
                    container: true,
                    explicitChildNodes: true,
                    label: context.l10n.coreCanopy,
                    child: SizedBox(
                      width: width * count,
                      height: height,
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          for (final (i, person) in widget.people.indexed)
                            _panel(
                              context,
                              geometry,
                              i,
                              person,
                              names[i],
                              repaint,
                            ),
                          if (widget.onInvite != null)
                            _invite(context, geometry, count - 1, repaint),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  /// Up to four panels share the width. When there are more, the last visible one is
  /// cut in half, which shows that there is more.
  static double _fit(double view, int count, double width) {
    if (count <= 4 || count * width <= view) {
      return math.min(view / math.max(1, count), _Metrics.widest(view));
    }
    final visible = math.max(1.5, (view / width - 0.5).floorToDouble() + 0.5);
    return view / visible;
  }

  /// The words below somebody who has not come yet.
  static const _soft = 0.72;

  Widget _panel(
    BuildContext context,
    CanopyGeometry geometry,
    int index,
    FbCanopyPerson person,
    String name,
    Listenable repaint,
  ) {
    final c = context.colors;
    final motion = _panels[person.id]!;
    final lit = person.id == widget.selectedId;
    final emergency = person.state == FbPersonState.sos;
    final words = person.state.words(context.l10n);
    final avatar = person.isInvited
        ? FbKeptPlace(name: person.name, size: _Metrics.avatar, onCanopy: true)
        : FbAvatar(
            name: person.name,
            colorIndex: person.colorIndex,
            photoUrl: person.photoUrl,
            size: _Metrics.avatar,
            state: person.state,
            onCanopy: true,
            onSun: lit && !emergency,
          );
    return Semantics(
      button: true,
      selected: lit,
      label: [person.name, ?words, ?person.spoken].join('. '),
      onTap: () => widget.onSelected(person.id),
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () {
          HapticFeedback.selectionClick();
          widget.onSelected(person.id);
        },
        child: _PanelContent(
          geometry: geometry,
          index: index,
          scroll: _scroll,
          repaint: repaint,
          opening: widget.opening,
          drop: () => motion.drop,
          avatar: avatar,
          label: name,
          labelColor: () => emergency
              ? c.onSos
              : person.isInvited
              ? c.onCanopy.withValues(alpha: _soft)
              : Color.lerp(c.onCanopy, c.onSun, motion.glow)!,
        ),
      ),
    );
  }

  Widget _invite(
    BuildContext context,
    CanopyGeometry geometry,
    int index,
    Listenable repaint,
  ) {
    final c = context.colors;
    final soft = c.onCanopy.withValues(alpha: _soft);
    return Semantics(
      button: true,
      label: context.l10n.coreInvite,
      onTap: widget.onInvite,
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: widget.onInvite,
        child: _PanelContent(
          geometry: geometry,
          index: index,
          scroll: _scroll,
          repaint: repaint,
          opening: widget.opening,
          drop: () => 0,
          avatar: DecoratedBox(
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(
                color: c.onCanopy.withValues(alpha: 0.4),
                width: 1.5,
              ),
            ),
            child: SizedBox.square(
              dimension: _Metrics.avatar,
              child: Icon(FbIcons.plus, color: soft, size: 20),
            ),
          ),
          label: context.l10n.coreInvite,
          labelColor: () => soft,
        ),
      ),
    );
  }
}

extension on BuildContext {
  /// Also works in initState, where the first frame has no motion anyway.
  bool get reduceMotionOrFalse =>
      getInheritedWidgetOfExactType<MediaQuery>()?.data.disableAnimations ??
      false;
}

class _PanelContent extends StatelessWidget {
  const _PanelContent({
    required this.geometry,
    required this.index,
    required this.scroll,
    required this.repaint,
    required this.opening,
    required this.drop,
    required this.avatar,
    required this.label,
    required this.labelColor,
  });

  final CanopyGeometry geometry;
  final int index;
  final ScrollController scroll;
  final Listenable repaint;
  final Animation<double>? opening;
  final double Function() drop;
  final Widget avatar;
  final String label;
  final Color Function() labelColor;

  @override
  Widget build(BuildContext context) {
    final metrics = _Metrics.of(context);
    final top = MediaQuery.paddingOf(context).top;
    // The avatar and the name move together, so that they stay one unit.
    final middleY =
        top + _Metrics.topGap + _Metrics.avatar * 0.75 + _Metrics.nameGap;
    return SizedBox(
      width: geometry.panel,
      height: geometry.edge + _Metrics.drop,
      child: AnimatedBuilder(
        animation: repaint,
        builder: (context, child) {
          final offset = scroll.offset;
          final open = opening?.value ?? 1;
          return Opacity(
            opacity: const Interval(0.5, 1).transform(open.clamp(0.0, 1.0)),
            child: Transform.translate(
              offset: Offset(geometry.lean(index, middleY, offset), drop()),
              child: Column(
                children: [
                  SizedBox(height: top + _Metrics.topGap),
                  child!,
                  const SizedBox(height: _Metrics.nameGap),
                  SizedBox(
                    height: metrics.nameLine,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: _Metrics.nameSide,
                      ),
                      child: Text(
                        label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        textAlign: TextAlign.center,
                        textDirection: directionOf(
                          label,
                          Directionality.of(context),
                        ),
                        style: context.type.caption.tinted(labelColor()),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
        child: avatar,
      ),
    );
  }
}

/// The soft lowering and the colour change of one panel.
class _PanelMotion {
  _PanelMotion(TickerProvider vsync, {required bool lit})
    : _lit = lit,
      _drop = AnimationController.unbounded(
        vsync: vsync,
        value: lit ? _Metrics.drop : 0,
      ),
      _glow = AnimationController(
        vsync: vsync,
        duration: FbMotion.fast,
        value: lit ? 1 : 0,
      );

  final AnimationController _drop;
  final AnimationController _glow;
  bool _lit;

  late final Listenable listenable = Listenable.merge([_drop, _glow]);

  double get drop => _drop.value;
  double get glow => FbMotion.ease.transform(_glow.value);

  void light({required bool on, required bool animate, required bool spring}) {
    if (on == _lit) return;
    _lit = on;
    final target = on ? _Metrics.drop : 0.0;
    if (spring) {
      _drop.animateWith(
        SpringSimulation(FbMotion.spring, _drop.value, target, _drop.velocity),
      );
    } else {
      _drop.value = target;
    }
    if (animate) {
      on ? _glow.forward() : _glow.reverse();
    } else {
      _glow.value = on ? 1 : 0;
    }
  }

  void dispose() {
    _drop.dispose();
    _glow.dispose();
  }
}

/// Where the seams run. The panels lie on a dome: at the lower edge they are evenly
/// wide, towards the top the seams lean to the middle of the screen, like the ribs
/// of an umbrella seen from below its rim.
@immutable
class CanopyGeometry {
  const CanopyGeometry({
    required this.view,
    required this.panel,
    required this.count,
    required this.top,
    required this.rtl,
    this.clock = 0,
    this.lift = 0.26,
  });

  final double view;
  final double panel;
  final int count;

  /// The highest point of the arches.
  final double top;
  final bool rtl;

  /// Height of the strip where the phone shows clock and battery.
  final double clock;

  /// How much narrower a panel is at the very top.
  final double lift;

  double get depth => (panel * 0.17).clamp(12.0, _Metrics.maxDepth);

  /// The tips, where two panels meet.
  double get edge => top + depth;

  /// Plain cloth before the first and after the last person, so that both can come to
  /// the middle.
  double get lead => (view - panel) / 2;

  /// Distance from the middle at height [y], as a part of the distance at the edge.
  double narrowing(double y) {
    final t = (1 - y / edge).clamp(0.0, 1.0);
    return 1 - lift * t * t;
  }

  /// Screen position of seam [i] at the lower edge.
  double seam(int i, double offset) {
    final x = lead + i * panel - offset;
    return rtl ? view - x : x;
  }

  double at(double seamX, double y, {double spread = 1}) =>
      view / 2 + (seamX - view / 2) * narrowing(y) * spread;

  /// How far something in the middle of panel [index] has to move sideways to stay
  /// in the middle at height [y].
  double lean(int index, double y, double offset) {
    final middle = (seam(index, offset) + seam(index + 1, offset)) / 2;
    return at(middle, y) - middle;
  }

  @override
  bool operator ==(Object other) =>
      other is CanopyGeometry &&
      view == other.view &&
      panel == other.panel &&
      count == other.count &&
      top == other.top &&
      rtl == other.rtl &&
      clock == other.clock &&
      lift == other.lift;

  @override
  int get hashCode => Object.hash(view, panel, count, top, rtl, clock, lift);
}

class _PanelPaint {
  const _PanelPaint({required this.motion, required this.emergency});

  final _PanelMotion motion;
  final bool emergency;
}

class _CanopyPainter extends CustomPainter {
  _CanopyPainter({
    required this.geometry,
    required this.offset,
    required this.opening,
    required this.panels,
    required this.pulse,
    required this.colors,
    required super.repaint,
  });

  final CanopyGeometry geometry;
  final double Function() offset;
  final double Function() opening;
  final List<_PanelPaint> panels;
  final Animation<double> pulse;
  final FbColors colors;

  @override
  void paint(Canvas canvas, Size size) {
    final g = geometry;
    final scroll = offset();
    final open = Curves.easeOutCubic.transform(opening().clamp(0.0, 1.0));
    final spread = 0.2 + 0.8 * open;
    final edge = g.edge * (0.45 + 0.55 * open);
    final depth = g.depth * open;

    double x(int seam, double y) =>
        g.at(g.seam(seam, scroll), y * g.edge / edge, spread: spread);

    /// One panel, from above the screen down to its arch, with the tips pointing down.
    Path panel(int i, double drop) {
      final a = g.rtl ? i + 1 : i;
      final b = g.rtl ? i : i + 1;
      final path = Path()..moveTo(x(a, 0), -1);
      _curve(path, (y) => x(a, y), 0, edge, down: true);
      final left = x(a, edge);
      final right = x(b, edge);
      final tip = edge + drop;
      path.lineTo(left, tip);
      if (depth > 0.5) {
        final half = (right - left) / 2;
        final radius = (half * half + depth * depth) / (2 * depth);
        path.arcToPoint(Offset(right, tip), radius: Radius.circular(radius));
      } else {
        path.lineTo(right, tip);
      }
      path.lineTo(right, edge);
      _curve(path, (y) => x(b, y), 0, edge, down: false);
      return path..close();
    }

    // The umbrella goes on beyond the first and the last person.
    final first = ((scroll - g.lead) / g.panel).floor() - 1;
    final last = first + (g.view / g.panel).ceil() + 3;
    final band = Path();
    for (var i = first; i <= last; i++) {
      final drop = i >= 0 && i < panels.length ? panels[i].motion.drop : 0.0;
      band.addPath(panel(i, math.max(0, drop)), Offset.zero);
    }
    final above = Rect.fromLTRB(0, -1, size.width, edge * 0.6);
    final ink = Paint()..color = colors.canopy;

    canvas
      ..drawPath(
        band.shift(const Offset(0, 6)),
        Paint()
          ..color = colors.shadow
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 12),
      )
      ..drawRect(above, ink);
    _drawCloth(canvas, band, colors.canopy);

    for (final (i, p) in panels.indexed) {
      final glow = p.motion.glow;
      if (glow == 0 && !p.emergency) continue;
      final Color color;
      if (p.emergency) {
        final deep = Color.lerp(colors.sos, const Color(0xFF000000), 0.16)!;
        color = Color.lerp(
          colors.sos,
          deep,
          Curves.easeInOut.transform(pulse.value),
        )!;
      } else {
        color = colors.sun.withValues(alpha: glow);
      }
      final cloth = panel(i, p.motion.drop);
      _drawCloth(canvas, cloth, color);
      if (!p.emergency) _darkenBehindClock(canvas, cloth, i, size, x);
    }

    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1
      ..color = colors.onCanopy.withValues(alpha: 0.16 * open);
    for (var i = first; i <= last; i++) {
      // Where a coloured panel begins, the colour is line enough.
      if (_coloured(i) || _coloured(i - 1)) continue;
      final path = Path()..moveTo(x(i, 0), 0);
      _curve(path, (y) => x(i, y), 0, edge, down: true);
      canvas.drawPath(path, line);
    }
  }

  /// The phone writes clock and battery in white at the sides. In the middle the yellow
  /// goes up to the edge of the screen; when somebody turns the umbrella by hand, it
  /// becomes dark behind them.
  void _darkenBehindClock(
    Canvas canvas,
    Path cloth,
    int index,
    Size size,
    double Function(int seam, double y) x,
  ) {
    final height = geometry.clock;
    if (height <= 0) return;
    final a = x(index, height / 2);
    final b = x(index + 1, height / 2);
    final free = size.width * 0.28;
    final beyond = math.max(
      free - math.min(a, b),
      math.max(a, b) - (size.width - free),
    );
    final strength = (beyond / 24).clamp(0.0, 1.0);
    if (strength == 0) return;
    final strip = Rect.fromLTRB(0, 0, size.width, height + 6);
    canvas
      ..save()
      ..clipPath(cloth)
      ..drawRect(
        strip,
        Paint()
          ..shader = LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            stops: const [0.6, 1],
            colors: [
              colors.canopy.withValues(alpha: strength),
              colors.canopy.withValues(alpha: 0),
            ],
          ).createShader(strip),
      )
      ..restore();
  }

  /// Fills a panel and rounds its tips.
  static void _drawCloth(Canvas canvas, Path path, Color color) {
    final solid = color.withValues(alpha: 1);
    if (color.a < 1) {
      canvas.saveLayer(null, Paint()..color = color);
    }
    canvas
      ..drawPath(path, Paint()..color = solid)
      ..drawPath(
        path,
        Paint()
          ..color = solid
          ..style = PaintingStyle.stroke
          ..strokeWidth = _Metrics.softness
          ..strokeJoin = StrokeJoin.round,
      );
    if (color.a < 1) canvas.restore();
  }

  bool _coloured(int i) =>
      i >= 0 &&
      i < panels.length &&
      (panels[i].emergency || panels[i].motion.glow > 0.5);

  static void _curve(
    Path path,
    double Function(double y) x,
    double from,
    double to, {
    required bool down,
  }) {
    const steps = 12;
    for (var i = 1; i <= steps; i++) {
      final t = down ? i / steps : 1 - i / steps;
      final y = from + (to - from) * t;
      path.lineTo(x(y), y);
    }
  }

  @override
  bool shouldRepaint(_CanopyPainter old) => true;
}

/// Turns within the range that fits what is lit now.
class _TurningPhysics extends ClampingScrollPhysics {
  const _TurningPhysics(this.range, {super.parent});

  final (double, double) Function() range;

  ScrollMetrics _within(ScrollMetrics position) {
    final (from, to) = range();
    return position.copyWith(minScrollExtent: from, maxScrollExtent: to);
  }

  @override
  _TurningPhysics applyTo(ScrollPhysics? ancestor) =>
      _TurningPhysics(range, parent: buildParent(ancestor));

  @override
  double applyBoundaryConditions(ScrollMetrics position, double value) =>
      super.applyBoundaryConditions(_within(position), value);

  @override
  Simulation? createBallisticSimulation(
    ScrollMetrics position,
    double velocity,
  ) => super.createBallisticSimulation(_within(position), velocity);
}

class _NoGlow extends ScrollBehavior {
  const _NoGlow();

  @override
  Widget buildOverscrollIndicator(
    BuildContext context,
    Widget child,
    ScrollableDetails details,
  ) => child;
}
