import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/simple/data/big_talks.dart';
import 'package:fambrella/features/simple/ui/big_page.dart';
import 'package:fambrella/features/simple/ui/big_scroll.dart';
import 'package:fambrella/features/simple/ui/big_tile.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Kişi seç": the family and everybody in it. Closes with the id of a conversation.
class BigPeople extends ConsumerWidget {
  const BigPeople({super.key});

  static Future<String?> open(BuildContext context) => Navigator.of(
    context,
  ).push(MaterialPageRoute(builder: (_) => const BigPeople()));

  @override
  Widget build(BuildContext context, WidgetRef ref) => BigPage(
    title: context.l10n.simpleChatWho,
    child: BigTiles([
      for (final talk in ref.watch(bigTalksProvider) ?? const <Talk>[])
        BigFaceTile(
          key: ValueKey(talk.id),
          face: TalkFace(talk),
          name: talk.title,
          line: hasNews(talk)
              ? BigNews(
                  context.l10n.coreBadge(n: talk.conversation.unread),
                  isLit: true,
                )
              : isWaitedFor(talk)
              ? BigFaceLine(context.l10n.coreAppOff)
              : null,
          onTap: () => Navigator.pop(context, talk.id),
        ),
    ], highest: 140),
  );
}

/// The face of a person, pale while their Fambrella is off, or the umbrella over all of
/// them.
class TalkFace extends StatelessWidget {
  const TalkFace(this.talk, {this.size = 64, super.key});

  final Talk talk;
  final double size;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    if (talk.isFamily) {
      return DecoratedBox(
        decoration: BoxDecoration(color: c.canopy, shape: BoxShape.circle),
        child: SizedBox.square(
          dimension: size,
          child: Icon(FbIconsFill.umbrella, size: size / 2, color: c.sun),
        ),
      );
    }
    final partner = talk.partner;
    return FbAvatar(
      name: talk.title,
      colorIndex: talk.other?.colorIndex,
      photoUrl: talk.other?.photoUrl,
      size: size,
      state: partner != null && partner.hearsNothing
          ? partner.avatarState
          : FbPersonState.ok,
    );
  }
}
