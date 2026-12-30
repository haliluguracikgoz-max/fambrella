import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Selin aileye katıldı": the moment for which somebody has installed the app. The
/// umbrella comes down, two of the family are in it already, and the new face falls into
/// the lit panel.
class JoinedPage extends ConsumerWidget {
  const JoinedPage(this.family, this.member, {super.key});

  final FamilyState family;
  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    // Right after the family was made this page belongs to the first minutes.
    final isNew = ref.watch(stageProvider) == AppStage.setup;
    void goOn() => isNew ? context.go(Links.start) : fbGoBack(context);

    // Whoever holds the phone knows that they are here. They stand beside the new face
    // only while nobody else does.
    final beside = [
      for (final other in [...family.others, family.me])
        if (other.id != member.id) other,
    ].take(2).toList();
    FbUmbrellaPlace place(Member one) => FbUmbrellaPlace(
      id: family.isMe(one) ? 'me' : one.id,
      name: one.firstName,
      face: (size) => MemberAvatar(one, size: size, showState: false),
      falls: one.id == member.id,
    );
    return PopScope(
      canPop: !isNew,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) goOn();
      },
      child: FbUmbrellaPage.low(
        umbrella: FbUmbrella(
          places: [
            place(beside.first),
            place(member),
            // The cloth has at least three panels, also over a family of two.
            beside.length < 2 ? null : place(beside.last),
          ],
          lit: 1,
          edge: FbUmbrella.low(context),
          comesDown: true,
        ),
        bottom: FbButton(l10n.coreContinue, onPressed: goOn),
        children: [
          Semantics(
            liveRegion: true,
            child: FbStepTitle(
              l10n.familyHasJoined(name: context.format.isolate(member.name)),
              subtitle: l10n.familyNowMany(n: family.active.length),
              isLarge: true,
            ),
          ),
          const SizedBox(height: FbSpace.x6 + FbSpace.x2),
        ],
      ),
    );
  }
}
