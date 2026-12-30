import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Where others find me: the point, and the circle for whoever sees me approximately.
typedef _Me = ({GeoPoint? at, ({GeoPoint at, double radiusM})? circle});

final _meProvider = Provider.autoDispose<_Me>((ref) {
  final id = ref.watch(meProvider.select((me) => me?.id));
  return (
    at: ref.watch(
      locationsProvider.select((read) => read.valueOrNull?.value[id ?? '']?.at),
    ),
    circle: ref.watch(
      sharesProvider.select((read) => read.valueOrNull?.value.myCircle),
    ),
  );
});

/// The map as somebody sees it with whom I share in this [mode]: my marker, my circle,
/// or nobody and the streets pale. It stands still while I choose, so that only what
/// they see changes.
class WhatTheySee extends ConsumerStatefulWidget {
  const WhatTheySee({required this.mode, required this.padding, super.key});

  final ShareMode? mode;
  final EdgeInsets padding;

  @override
  ConsumerState<WhatTheySee> createState() => _WhatTheySeeState();
}

class _WhatTheySeeState extends ConsumerState<WhatTheySee> {
  final _map = FbMapController();

  @override
  void dispose() {
    _map.dispose();
    super.dispose();
  }

  static MapCamera _cameraFor(_Me me) => switch (me) {
    (circle: final circle?, at: _) => MapFit([
      for (final bearing in const [0.0, 90.0, 180.0, 270.0])
        circle.at.offset(circle.radiusM, bearing),
    ]),
    (circle: _, at: final at?) => MapAt.person(at),
    _ => const MapAt.farOut(),
  };

  @override
  Widget build(BuildContext context) {
    final member = ref.watch(meProvider);
    final me = ref.watch(_meProvider);
    ref.listen(_meProvider, (_, me) => _map.move(_cameraFor(me)));
    final mode = widget.mode;
    final at = switch (mode) {
      ShareMode.precise => me.at,
      ShareMode.approximate => me.circle?.at,
      ShareMode.off || null => null,
    };
    return ExcludeSemantics(
      child: Stack(
        fit: StackFit.expand,
        children: [
          FbMap(
            controller: _map,
            camera: _cameraFor(me),
            padding: widget.padding,
            gestures: false,
            items: [
              if (member != null && at != null)
                MapPerson(
                  id: member.id,
                  at: at,
                  name: member.firstName,
                  colorIndex: member.colorIndex,
                  photoUrl: member.photoUrl,
                  approximateRadiusM: mode == ShareMode.approximate
                      ? me.circle?.radiusM
                      : null,
                  isLit: true,
                ),
            ],
          ),
          IgnorePointer(
            child: AnimatedOpacity(
              opacity: mode == ShareMode.off ? 0.6 : 0,
              duration: FbMotion.fast,
              child: ColoredBox(color: context.colors.ground),
            ),
          ),
        ],
      ),
    );
  }
}
