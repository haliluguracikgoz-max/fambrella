import 'dart:async';

import 'package:fambrella/features/checkins/data/paths.dart';
import 'package:fambrella/features/checkins/ui/ask_screen.dart';
import 'package:fambrella/features/checkins/ui/checkin_screen.dart';
import 'package:fambrella/features/checkins/ui/checkins_screen.dart';
import 'package:fambrella/features/checkins/ui/home_parts.dart';
import 'package:fambrella/modules/modules.dart';

/// "Nasılsın?" and "İyiyim": asking somebody or everybody, answering, and what has become
/// of a question. The big-button mode has a tile of its own, from the feature `simple`.
final checkinsModule = FeatureModule(
  name: 'checkins',
  routes: [
    GoRoute(path: checkinsPath, builder: (_, _) => const CheckinsScreen()),
    GoRoute(
      path: '/checkins/:id',
      builder: (_, state) => CheckinScreen(id: state.pathParameters['id']!),
    ),
    GoRoute(path: Links.askEverybody, builder: (_, _) => const AskScreen()),
    GoRoute(
      path: askPath(':id'),
      builder: (_, state) => AskScreen(memberId: state.pathParameters['id']),
    ),
  ],
  personActions: [
    PersonAction.quick(
      order: 10,
      icon: FbIcons.handWaving,
      label: (l) => l.checkinsTitle,
      onPressed: (context, _, member) =>
          unawaited(context.push(askPath(member.id))),
    ),
    PersonAction.quick(
      order: 20,
      icon: FbIcons.check,
      label: (l) => l.checkinsOk,
      isVisible: (family, member) =>
          family.isMe(member) && family.active.length > 1,
      onPressed: (context, ref, _) => unawaited(tellFamily(context, ref)),
    ),
  ],
  personHeadline: questionHeadline,
  homeBanners: questionBanners,
  today: const TodaySource(items: questionsOfToday),
);
