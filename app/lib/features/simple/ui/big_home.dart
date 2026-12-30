import 'dart:async';

import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/domain/meds/meds.dart';
import 'package:fambrella/features/simple/data/big_calls.dart';
import 'package:fambrella/features/simple/data/big_mode.dart';
import 'package:fambrella/features/simple/simple_links.dart';
import 'package:fambrella/features/simple/ui/big_leave.dart';
import 'package:fambrella/features/simple/ui/big_page.dart';
import 'package:fambrella/features/simple/ui/big_scroll.dart';
import 'package:fambrella/features/simple/ui/big_tile.dart';
import 'package:fambrella/features/simple/ui/chat_tile.dart';
import 'package:fambrella/features/simple/ui/help_tile.dart';
import 'package:fambrella/features/simple/ui/meds_tile.dart';
import 'package:fambrella/features/simple/ui/ok_tile.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The whole app for somebody of eighty: the day, and a few large buttons.
class BigHome extends ConsumerStatefulWidget {
  const BigHome({super.key});

  @override
  ConsumerState<BigHome> createState() => _BigHomeState();
}

class _BigHomeState extends ConsumerState<BigHome> {
  VoidCallback? _callOff;

  @override
  void initState() {
    super.initState();
    ref.listenManual<Checkin?>(
      questionToMeProvider,
      _openQuestion,
      fireImmediately: true,
    );
  }

  @override
  void dispose() {
    _callOff?.call();
    super.dispose();
  }

  /// "Nasılsın?" comes to the front by itself, whatever page is open, and once more with
  /// each of its steps. Whoever is calling for help themselves comes first.
  void _openQuestion(Checkin? before, Checkin? now) {
    if (now != null && now.id == before?.id && now.step == before?.step) return;
    _callOff?.call();
    _callOff = null;
    if (now == null) return;
    final router = GoRouter.of(context);
    final page = Links.checkin(now.id);
    _callOff = openByItself(router, () {
      if (router.state.uri.path != page) unawaited(router.push(page));
    });
  }

  @override
  Widget build(BuildContext context) {
    if (ref.watch(introProvider)) return const BigIntro();
    final l10n = context.l10n;
    // Only what is about somebody's life. The rest is for the others in the family.
    final alarms = mostUrgent([
      for (final module in ref.watch(featureModulesProvider))
        for (final banner
            in module.homeBanners?.call(ref) ?? const <HomeBanner>[])
          if (banner.priority == HomeBannerPriority.sos) banner,
    ]);
    final meds = FbBuild.health
        ? ref.watch(familyMedsProvider).valueOrNull?.value.mine
        : null;
    final mine = meds != null && MedsTile.isFor(meds) ? meds : null;
    final medsAreLit = mine != null && MedsTile.isLit(mine);
    final hasNews = ref.watch(unreadProvider) > 0;
    const chat = 2;
    return Scaffold(
      backgroundColor: context.colors.ground,
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const _Header(),
            for (final alarm in alarms)
              Padding(
                key: ValueKey(alarm.id),
                padding: FbSpace.page.copyWith(bottom: FbSpace.item),
                child: Builder(builder: alarm.builder),
              ),
            Expanded(
              child: Padding(
                padding: FbSpace.page.copyWith(bottom: bigLowerEdge(context)),
                child: FbLiveBuilder(
                  builder: (context) => BigTiles(
                    [
                      const OkTile(),
                      BigTile(
                        icon: FbIcons.phone,
                        label: l10n.simpleCall,
                        // They take the room of the word in large text.
                        trail: context.textScale < 1.2 ? const _Faces() : null,
                        onTap: () => unawaited(context.push(SimpleLinks.call)),
                      ),
                      ChatTile(isLit: !medsAreLit),
                      if (mine != null) MedsTile(mine),
                      const HelpTile(),
                    ],
                    lit: medsAreLit
                        ? chat + 1
                        : hasNews
                        ? chat
                        : null,
                    keepsLast: true,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The day, and the quiet way out.
class _Header extends ConsumerWidget {
  const _Header();

  @override
  Widget build(BuildContext context, WidgetRef ref) => Padding(
    padding: const EdgeInsetsDirectional.only(
      start: FbSpace.margin,
      end: FbSpace.x1,
      top: FbSpace.x2,
      bottom: FbSpace.x2,
    ),
    child: Row(
      children: [
        Expanded(
          child: FbTitle(
            context.format.sentence(
              context.format.longDay(ref.watch(dayProvider)),
            ),
          ),
        ),
        FbIconButton(
          FbIcons.gearSix,
          label: context.l10n.simpleSettings,
          color: context.colors.inkSoft,
          onPressed: () => unawaited(askToLeave(context)),
        ),
      ],
    ),
  );
}

/// The first three one can call.
class _Faces extends ConsumerWidget {
  const _Faces();

  @override
  Widget build(BuildContext context, WidgetRef ref) => ExcludeSemantics(
    child: FbAvatarStack(
      size: 40,
      people: [
        for (final member in ref.watch(callableProvider).take(3))
          (
            name: member.name,
            colorIndex: member.colorIndex,
            photoUrl: member.photoUrl,
          ),
      ],
    ),
  );
}
