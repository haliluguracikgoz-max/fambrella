import 'dart:async';

import 'package:fambrella/features/sos/data/own_sos.dart';
import 'package:fambrella/features/sos/data/received_words.dart';
import 'package:fambrella/features/sos/data/sos_providers.dart';
import 'package:fambrella/features/sos/ui/call_screen.dart';
import 'package:fambrella/features/sos/ui/crash_drill_sheet.dart';
import 'package:fambrella/features/sos/ui/emergency_screen.dart';
import 'package:fambrella/features/sos/ui/practice_page.dart';
import 'package:fambrella/features/sos/ui/silent_end_page.dart';
import 'package:fambrella/features/sos/ui/silent_people_page.dart';
import 'package:fambrella/features/sos/ui/silent_screen.dart';
import 'package:fambrella/features/sos/ui/sos_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// An emergency: starting it, following it, ending it.
final sosModule = FeatureModule(
  name: 'sos',
  tab: FeatureTab(
    tab: FbTab.sos,
    route: GoRoute(
      path: Links.emergency,
      builder: (_, _) => const EmergencyScreen(),
    ),
    isAlone: (ref) => ref.watch(ownLoudSosProvider) != null,
  ),
  routes: [
    GoRoute(
      path: '/sos/:id',
      builder: (_, state) => SosScreen(id: state.pathParameters['id']!),
    ),
    // Only for the own silent one, from inside the app.
    GoRoute(
      path: '/sos/:id/end',
      builder: (_, state) => SilentEndPage(id: state.pathParameters['id']!),
    ),
    GoRoute(
      path: Links.sosPractice,
      builder: (_, _) => const IfHelpComes(PracticePage()),
    ),
    GoRoute(
      path: Links.crashDrill,
      pageBuilder: (_, _) => const FbSheetPage<void>(child: CrashDrillSheet()),
    ),
    GoRoute(
      path: Links.silentSos,
      builder: (_, _) => const IfHelpComes(SilentScreen()),
    ),
    GoRoute(
      path: Links.silentSosPeople,
      builder: (_, _) => const IfHelpComes(SilentPeoplePage()),
    ),
  ],
  homeBanners: _othersInDanger,
  strip: (ref) => _ownStrip(ref) ?? _othersStrip(ref),
  overlay: _edgeLight,
  hidesOverlay: _isOwnInFront,
);

/// Somebody else needs help. Stays above the map until it is over.
List<HomeBanner> _othersInDanger(WidgetRef ref) => [
  for (final sos in ref.watch(othersInDangerProvider))
    HomeBanner(
      id: 'sos-${sos.id}',
      priority: HomeBannerPriority.sos,
      at: sos.startedAt,
      builder: (context) => FbBanner(
        tone: FbTone.sos,
        icon: FbIconsFill.siren,
        title: sos.title(context.format, nameOf: (_) => null),
        message: sos.isSilent ? context.l10n.sosDontCall : null,
        onTap: () => unawaited(context.push(Links.sos(sos.id))),
        floating: true,
      ),
    ),
];

/// The own SOS goes on while its page is closed. A silent one never shows here.
RunningStrip? _ownStrip(WidgetRef ref) {
  final own = ref.watch(ownLoudSosProvider);
  if (own == null) return null;
  final began = ref.watch(ownSosBeganProvider);
  final page = Links.sos(own.id);
  return RunningStrip(
    priority: HomeBannerPriority.sos,
    label: (format) => format.l10n.sosStrip(
      time: format.countdown(
        Duration(seconds: format.now.difference(began ?? format.now).inSeconds),
      ),
    ),
    spoken: (l10n) => l10n.sosRunning,
    path: page,
    isAt: (path) => path == page || path == Links.emergency,
  );
}

/// The same as [_othersInDanger] for whoever has no map: with the big buttons, before the
/// app is set up, and when it is closed because the licence has ended.
RunningStrip? _othersStrip(WidgetRef ref) {
  if (ref.watch(stageProvider) == AppStage.ready) return null;
  final sos = ref.watch(othersInDangerProvider).firstOrNull;
  if (sos == null) return null;
  String words(FbFormat format) => sos.title(format, nameOf: (_) => null);
  return RunningStrip(
    priority: HomeBannerPriority.sos,
    label: words,
    spoken: (l10n) => words(
      FbFormat(FbLanguage.fromLocale(Locale(l10n.localeName)), l10n: l10n),
    ),
    path: Links.sos(sos.id),
  );
}

/// The edge of the screen is lit until this person has seen that somebody needs help. A
/// silent one lights nothing: whoever is the reason for it may look at this phone too.
Widget? _edgeLight(BuildContext context, WidgetRef ref) {
  final me = ref.watch(myMembershipsProvider);
  final isUnseen = ref
      .watch(othersInDangerProvider)
      .any(
        (sos) =>
            !sos.isSilent &&
            sos.responseOf(me[sos.familyId] ?? '')?.seenAt == null,
      );
  return isUnseen ? const FbEmergencyEdge() : null;
}

/// On the page of the own SOS the light waits, as the sound does. There it would look
/// like something about their own.
bool _isOwnInFront(WidgetRef ref, String path) {
  final own = ref.watch(ownSosProvider).valueOrNull;
  if (own == null || own.stage == SosStage.ended) return false;
  final start = own.kind == SosKind.silent ? Links.silentSos : Links.emergency;
  return path == start || path.startsWith(Links.sos(own.id));
}
