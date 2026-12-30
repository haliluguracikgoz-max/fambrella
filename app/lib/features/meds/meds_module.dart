import 'dart:async';

import 'package:fambrella/features/meds/data/meds_providers.dart';
import 'package:fambrella/features/meds/meds_links.dart';
import 'package:fambrella/features/meds/ui/edit_med_screen.dart';
import 'package:fambrella/features/meds/ui/give_answer.dart';
import 'package:fambrella/features/meds/ui/meds_screen.dart';
import 'package:fambrella/features/meds/ui/meds_today.dart';
import 'package:fambrella/features/meds/ui/meds_words.dart';
import 'package:fambrella/features/meds/ui/week_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Medicines: what is due, for oneself and for the people one looks after. The phone
/// rings from the plan the server sends it, see `server/src/modules/meds/phone.ts`.
final medsModule = FeatureModule(
  name: 'meds',
  routes: [
    GoRoute(path: MedsLinks.mine, builder: (_, _) => const MedsScreen()),
    GoRoute(
      path: MedsLinks.add(),
      builder: (_, state) =>
          EditMedScreen.add(of: state.uri.queryParameters['for']),
    ),
    GoRoute(
      path: MedsLinks.of(':memberId'),
      builder: (_, state) => MedsScreen.of(state.pathParameters['memberId']!),
    ),
    GoRoute(
      path: MedsLinks.week(of: ':memberId'),
      builder: (_, state) => WeekScreen(state.pathParameters['memberId']!),
    ),
    // Below the others, because `:id` fits all of them.
    GoRoute(
      path: Links.med(':id'),
      builder: (_, state) => MedsScreen.withMed(state.pathParameters['id']!),
    ),
    GoRoute(
      path: MedsLinks.edit(':id'),
      builder: (_, state) => EditMedScreen.change(state.pathParameters['id']!),
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.safety,
      order: 40,
      icon: FbIcons.pill,
      label: (l) => l.medsTitle,
      path: MedsLinks.mine,
    ),
  ],
  today: TodaySource(
    items: medsToday,
    adds: [
      TodayAdd(
        order: 30,
        icon: FbIcons.pill,
        label: (l) => l.medsOne,
        path: MedsLinks.add(),
      ),
    ],
  ),
  personActions: [
    PersonAction.row(
      order: 40,
      icon: FbIcons.pill,
      label: (l) => l.medsTitle,
      value: (context, ref, member) {
        final all = ref.watch(familyMedsProvider).valueOrNull?.value;
        return all == null
            ? null
            : MedsWords.of(context).worry(all.of(member.id));
      },
      onPressed: (context, ref, member) =>
          unawaited(context.push(MedsLinks.of(member.id))),
      isVisible: (family, member) =>
          member.isActive &&
          !family.isMe(member) &&
          family.canSee(member, Private.meds),
    ),
  ],
  overlay: tellRefusedAnswers,
);
