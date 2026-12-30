import 'package:fambrella/features/simple/data/big_mode.dart';
import 'package:fambrella/features/simple/simple_links.dart';
import 'package:fambrella/features/simple/ui/big_call.dart';
import 'package:fambrella/features/simple/ui/big_chat.dart';
import 'package:fambrella/features/simple/ui/big_health.dart';
import 'package:fambrella/features/simple/ui/big_home.dart';
import 'package:fambrella/features/simple/ui/big_meds.dart';
import 'package:fambrella/features/simple/ui/big_switch.dart';
import 'package:fambrella/features/simple/ui/suggestion_opener.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart' show ValueKey;

/// The big-button mode: another interface for the same family. `gate` keeps everybody
/// who uses it on these pages and everybody else away from them.
final simpleModule = FeatureModule(
  name: 'simple',
  routes: [
    GoRoute(
      path: Links.simple,
      builder: (_, _) => const BigHome(),
      routes: [
        GoRoute(
          path: SimpleLinks.call.split('/').last,
          builder: (_, _) => const BigCall(),
        ),
        // Side by side, so that "Geri" always leads to the large tiles.
        GoRoute(
          path: SimpleLinks.chat().split('/').last,
          builder: (_, _) => const BigChatFinder(),
        ),
        GoRoute(
          path: SimpleLinks.chat(':id').split('/').skip(2).join('/'),
          builder: (_, state) {
            final id = state.pathParameters['id']!;
            return BigChat(id, key: ValueKey(id));
          },
        ),
        if (FbBuild.health) ...[
          GoRoute(
            path: SimpleLinks.meds.split('/').last,
            builder: (_, _) => const BigMeds(),
          ),
          GoRoute(
            path: SimpleLinks.health.split('/').last,
            builder: (_, _) => const BigHealth(),
          ),
        ],
      ],
    ),
  ],
  homeBanners: (ref) => [
    if (ref.watch(suggestionProvider))
      HomeBanner(
        id: 'simple',
        priority: HomeBannerPriority.offline,
        builder: (_) => const SuggestionOpener(),
      ),
  ],
  personSettings: [
    PersonSetting(
      group: PersonSettingGroup.profile,
      order: 60,
      isVisible: (family, member) =>
          member.isActive && family.canEdit(member, Editable.profile),
      builder: (_, _, member) => BigButtonsSwitch(member),
    ),
  ],
  onStart: (ref) async => ref.read(introProvider),
);
