import 'dart:async';

import 'package:fambrella/features/home/ui/home_screen.dart';
import 'package:fambrella/features/home/ui/light_somebody.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

/// The family map with the canopy. Banners, layers and actions come from all features.
final homeModule = FeatureModule(
  name: 'home',
  tab: FeatureTab(
    tab: FbTab.family,
    route: GoRoute(path: Links.home, builder: (_, _) => const HomeScreen()),
  ),
  routes: [
    GoRoute(
      path: Links.member(':id'),
      pageBuilder: (_, state) =>
          LightSomebody.page(state, state.pathParameters['id']!),
    ),
  ],
  homeBanners: (ref) => [
    if (ref.watch(networkProvider).valueOrNull == false)
      HomeBanner(
        id: 'offline',
        priority: HomeBannerPriority.offline,
        builder: (context) => FbBanner(
          tone: FbTone.warn,
          icon: FbIcons.wifiSlash,
          title: context.l10n.homeOffline,
          floating: true,
        ),
      ),
  ],
  personActions: [
    // While Fambrella is off on their phone, a message goes the way it went before.
    PersonAction.quick(
      order: 25,
      icon: FbIcons.chatText,
      label: (l) => l.homeSms,
      needs: PhoneNeed.nothing,
      isVisible: (_, member) =>
          (member.presence?.isOff ?? false) && (member.phone ?? '').isNotEmpty,
      onPressed: (_, _, member) =>
          unawaited(launchUrl(Uri(scheme: 'sms', path: member.phone))),
    ),
    PersonAction.quick(
      order: 40,
      icon: FbIcons.navigationArrow,
      label: (l) => l.homeDirections,
      needsPosition: true,
      onPressed: _showWay,
    ),
  ],
);

/// Opens the map app of the phone with the way to this person.
void _showWay(BuildContext context, WidgetRef ref, Member member) {
  final at = ref.read(locationsProvider).valueOrNull?.value[member.id]?.at;
  if (at == null) {
    showFbToast(context, context.l10n.coreNoLocation);
    return;
  }
  final point = '${at.lat},${at.lng}';
  unawaited(
    launchUrl(
      Uri.parse('geo:$point?q=$point(${Uri.encodeComponent(member.name)})'),
    ),
  );
}
