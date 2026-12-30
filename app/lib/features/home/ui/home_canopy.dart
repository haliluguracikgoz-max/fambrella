import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';

/// Which umbrella hangs above the map.
enum HomeUmbrella {
  /// One panel for everybody.
  family,

  /// Nobody else has joined yet: I am in the middle, and there is room beside me.
  alone,

  /// The protection is switched off on this phone.
  rolledUp;

  /// How far down it hangs, with the panel that is lit.
  double heightOf(BuildContext context) => switch (this) {
    family => FbCanopy.heightOf(context),
    alone => _edgeAlone(context) + FbUmbrella.drop,
    rolledUp => _edgeRolledUp(context),
  };

  static double _edgeAlone(BuildContext context) =>
      132 +
      MediaQuery.paddingOf(context).top +
      20 * (context.textScale.clamp(1.0, 2.0) - 1);

  static double _edgeRolledUp(BuildContext context) =>
      MediaQuery.paddingOf(context).top + 24;
}

/// The umbrella of home. It is rolled up and let down again with the protection, and is
/// a large one until the family has come.
class HomeCanopy extends StatefulWidget {
  const HomeCanopy({
    required this.umbrella,
    required this.family,
    required this.canopy,
    required this.onMe,
    super.key,
  });

  final HomeUmbrella umbrella;
  final FamilyState? family;

  /// The one with everybody, for [HomeUmbrella.family].
  final Widget canopy;

  /// The panel in the middle was tapped while I am alone.
  final VoidCallback onMe;

  @override
  State<HomeCanopy> createState() => _HomeCanopyState();
}

class _HomeCanopyState extends State<HomeCanopy>
    with SingleTickerProviderStateMixin {
  bool get _isOpen => widget.umbrella != HomeUmbrella.rolledUp;

  /// 0 is rolled up, 1 open.
  late final _down = AnimationController.unbounded(
    vsync: this,
    value: _isOpen ? 1 : 0,
  );

  /// The umbrella is the same one while it moves and when it has arrived.
  final _umbrella = GlobalKey();

  /// The one that was there before it was rolled up goes up, not another one.
  late HomeUmbrella _above = _isOpen ? widget.umbrella : HomeUmbrella.family;

  @override
  void didUpdateWidget(HomeCanopy oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_isOpen) _above = widget.umbrella;
    final wasOpen = oldWidget.umbrella != HomeUmbrella.rolledUp;
    if (_isOpen == wasOpen) return;
    final goal = _isOpen ? 1.0 : 0.0;
    if (context.reduceMotion) {
      _down.value = goal;
    } else if (_isOpen) {
      _down
          .animateWith(SpringSimulation(FbMotion.spring, _down.value, goal, 0))
          // The spring ends a hair beside it.
          .whenComplete(() => _down.value = goal);
    } else {
      unawaited(
        _down.animateTo(goal, duration: FbMotion.turn, curve: FbMotion.ease),
      );
    }
  }

  @override
  void dispose() {
    _down.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final umbrella = AnimatedSwitcher(
      key: _umbrella,
      duration: context.reduceMotion ? Duration.zero : FbMotion.turn,
      // The new one appears above the old one, so that no map shines through.
      switchOutCurve: const Threshold(0),
      layoutBuilder: (now, before) => Stack(children: [...before, ?now]),
      child: _above == HomeUmbrella.alone && widget.family != null
          ? _Alone(widget.family!, onMe: widget.onMe)
          : KeyedSubtree(
              key: const ValueKey(HomeUmbrella.family),
              child: widget.canopy,
            ),
    );
    return AnimatedBuilder(
      animation: _down,
      child: umbrella,
      builder: (context, child) {
        final down = _down.value;
        if (down == 1) return child!;
        final edge = _RolledUp(HomeUmbrella._edgeRolledUp(context));
        if (down == 0) return edge;
        return Stack(
          children: [
            // Closes the gap when the umbrella comes down a little too far.
            edge,
            IgnorePointer(
              child: Transform.translate(
                offset: Offset(0, (down - 1) * _above.heightOf(context)),
                child: child,
              ),
            ),
          ],
        );
      },
    );
  }
}

/// Me under the large umbrella, with a place kept on both sides.
class _Alone extends StatelessWidget {
  const _Alone(this.family, {required this.onMe})
    : super(key: const ValueKey(HomeUmbrella.alone));

  final FamilyState family;
  final VoidCallback onMe;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final me = family.me;
    final invited = [
      for (final member in family.members)
        if (!member.isActive) member,
    ];
    final (first, second) = (invited.firstOrNull, invited.elementAtOrNull(1));
    FbUmbrellaPlace keptFor(Member? member, String id) => member == null
        ? FbUmbrellaPlace.free(id: id)
        : FbUmbrellaPlace(
            id: member.id,
            name: member.firstName,
            face: (size) =>
                FbKeptPlace(name: member.name, size: size, onCanopy: true),
          );
    void open(String path) => unawaited(context.push<void>(path));
    Widget panel(String label, VoidCallback? onTap) => Expanded(
      child: Semantics(
        button: onTap != null,
        label: label,
        onTap: onTap,
        excludeSemantics: true,
        child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: onTap),
      ),
    );
    Widget side(Member? member) => member == null
        ? family.canManage
              ? panel(l10n.coreInvite, () => open(Links.inviteSomebody))
              : const Spacer()
        : panel(
            '${member.name}. ${l10n.coreInvited}',
            () => open(
              family.canManage ? Links.invitation(member.id) : Links.family,
            ),
          );

    final edge = HomeUmbrella._edgeAlone(context);
    return AnnotatedRegion(
      value: fbSystemBars(context, darkBehind: true),
      child: SizedBox(
        // Room for the panel that is lit and its round tips.
        height: edge + 12,
        child: Stack(
          fit: StackFit.expand,
          children: [
            ExcludeSemantics(
              child: FbUmbrella(
                places: [
                  keptFor(first, 'first'),
                  FbUmbrellaPlace(
                    id: me.id,
                    name: me.firstName,
                    face: (size) =>
                        MemberAvatar(me, size: size, showState: false),
                  ),
                  keptFor(second, 'second'),
                ],
                lit: 1,
                edge: edge,
                face: 56,
                opens: true,
                hasArrow: false,
              ),
            ),
            Padding(
              padding: EdgeInsets.only(top: MediaQuery.paddingOf(context).top),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [side(first), panel(me.name, onMe), side(second)],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Only the edge of the umbrella is left below the clock.
class _RolledUp extends StatelessWidget {
  const _RolledUp(this.height);

  final double height;

  @override
  Widget build(BuildContext context) => AnnotatedRegion(
    value: fbSystemBars(context, darkBehind: true),
    child: CustomPaint(
      painter: _Edge(
        cloth: context.colors.canopy,
        shadow: context.colors.shadow,
      ),
      size: Size(double.infinity, height),
    ),
  );
}

class _Edge extends CustomPainter {
  const _Edge({required this.cloth, required this.shadow});

  final Color cloth;
  final Color shadow;

  static const _depth = 12.0;

  @override
  void paint(Canvas canvas, Size size) {
    final arches = math.max(1, (size.width / 72).round());
    final width = size.width / arches;
    final half = width / 2;
    final radius = Radius.circular(
      (half * half + _depth * _depth) / (2 * _depth),
    );
    final path = Path()
      ..moveTo(0, -4)
      ..lineTo(0, size.height);
    for (var i = 1; i <= arches; i++) {
      path.arcToPoint(Offset(i * width, size.height), radius: radius);
    }
    path
      ..lineTo(size.width, -4)
      ..close();
    canvas
      ..drawPath(
        path.shift(const Offset(0, 6)),
        Paint()
          ..color = shadow
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 6),
      )
      ..drawPath(path, Paint()..color = cloth)
      // The tips are a little round, like cloth.
      ..drawPath(
        path,
        Paint()
          ..color = cloth
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.5
          ..strokeJoin = StrokeJoin.round,
      );
  }

  @override
  bool shouldRepaint(_Edge old) => old.cloth != cloth || old.shadow != shadow;
}
