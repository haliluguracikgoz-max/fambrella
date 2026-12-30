import 'dart:async';

import 'package:fambrella/features/sharing/ui/share_page.dart';
import 'package:fambrella/features/sharing/ui/sharing_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// Who sees whose location, and for how long.
final sharingModule = FeatureModule(
  name: 'sharing',
  routes: [
    GoRoute(path: Links.sharing, builder: (_, _) => const SharingScreen()),
    GoRoute(
      path: '/sharing/:who',
      builder: (_, state) {
        final who = state.pathParameters['who']!;
        return SharePage(
          memberId: who == 'all' ? null : who,
          mode: ShareMode.values.asNameMap()[state.uri.queryParameters['mode']],
        );
      },
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.family,
      order: 20,
      icon: FbIcons.mapPin,
      label: (l) => l.sharingTitle,
      path: Links.sharing,
      value: _seenBy,
    ),
  ],
  personActions: [
    PersonAction.quick(
      order: 30,
      icon: FbIcons.eye,
      label: (l) => l.sharingAction,
      isVisible: (family, member) => family.isMe(member),
      onPressed: (context, _, _) =>
          unawaited(context.push<void>(Links.sharing)),
    ),
  ],
);

/// "Seni 4 kişi görüyor"
String? _seenBy(BuildContext context, WidgetRef ref) {
  final shares = ref.watch(sharesProvider).valueOrNull?.value;
  return shares == null || shares.items.isEmpty
      ? null
      : context.format.seenBy(
          shares.seenBy,
          problem: ref.watch(sendingProblemProvider),
        );
}
