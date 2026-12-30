import 'dart:async';

import 'package:fambrella/features/siren/data/sirens.dart';
import 'package:fambrella/features/siren/ui/siren_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// Ringing another phone, also a silent one.
final sirenModule = FeatureModule(
  name: 'siren',
  routes: [
    GoRoute(
      path: Links.siren(),
      builder: (_, state) {
        final to = state.uri.queryParameters['to'];
        return SirenScreen(key: ValueKey(to), to: to);
      },
    ),
  ],
  personActions: [
    PersonAction.quick(
      order: 50,
      icon: FbIcons.siren,
      label: (l) => l.sirenTitle,
      isVisible: (family, member) => family.canRingSiren(member),
      onPressed: (context, _, member) =>
          unawaited(context.push(Links.siren(member.id))),
    ),
  ],
  strip: _ownStrip,
);

/// It goes on ringing while its page is closed.
RunningStrip? _ownStrip(WidgetRef ref) {
  final siren = ref.watch(ringingHereProvider);
  if (siren == null) return null;
  return RunningStrip(
    priority: HomeBannerPriority.running,
    label: (format) => format.l10n.sirenStrip(
      time: format.countdown(
        Duration(seconds: format.now.difference(siren.at).inSeconds),
      ),
    ),
    spoken: (l10n) => l10n.sirenTitle,
    path: Links.siren(),
  );
}
