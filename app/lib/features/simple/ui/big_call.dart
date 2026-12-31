import 'dart:async';

import 'package:fambrella/features/simple/data/big_calls.dart';
import 'package:fambrella/features/simple/ui/big_page.dart';
import 'package:fambrella/features/simple/ui/big_scroll.dart';
import 'package:fambrella/features/simple/ui/big_tile.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Ara": everybody with a face, a name and where they are. The whole tile calls.
class BigCall extends ConsumerWidget {
  const BigCall({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final people = ref.watch(callableProvider);
    // A long or large name needs its room. The title says that this page is for calling.
    final hasSign =
        context.textScale <= 1.3 &&
        people.every(
          (member) => BigFaceTile.hasRoomBeside(context, member.name, _sign),
        );
    return BigPage(
      title: l10n.simpleCallTitle,
      child: people.isEmpty
          ? Text(
              l10n.simpleCallNobody,
              style: context.type.heading
                  .copyWith(fontWeight: FontWeight.w400)
                  .tinted(context.colors.inkSoft),
            )
          : FbLiveBuilder(
              builder: (_) => BigTiles([
                for (final member in people)
                  _PersonTile(
                    member,
                    hasSign: hasSign,
                    key: ValueKey(member.id),
                  ),
              ], highest: 140),
            ),
    );
  }
}

/// The size of the telephone at the end of a tile.
const _sign = 28.0;

class _PersonTile extends ConsumerWidget {
  const _PersonTile(this.member, {required this.hasSign, super.key});

  final Member member;
  final bool hasSign;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final where = _whereabouts(
      member,
      ref.watch(wordsProvider)(member, context.format),
      context.format,
    );

    Future<void> call() async {
      final isCalling = await ref.read(dialProvider)(member.phone!);
      if (isCalling || !context.mounted) return;
      showFbToast(context, l10n.simpleCallNotHere);
    }

    return BigFaceTile(
      face: MemberAvatar(member, size: 64, showState: false),
      name: member.name,
      line: where == null && hasSign
          ? null
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (where != null) BigFaceLine(where),
                if (!hasSign)
                  Semantics(
                    label: l10n.simpleCall,
                    child: const SizedBox.shrink(),
                  ),
              ],
            ),
      end: hasSign
          ? Icon(FbIcons.phone, size: _sign, semanticLabel: l10n.simpleCall)
          : null,
      onTap: () => unawaited(call()),
    );
  }
}

/// "Okulda", the name of a place that has one, or null when nobody knows right now.
String? _whereabouts(Member member, PersonWords words, FbFormat format) {
  final l10n = format.l10n;
  final Presence(:state, :place, :lastSeenAt) =
      member.presence ?? const Presence(state: PresenceState.ok);
  if (state == PresenceState.off) return words.what;
  if (words.isSentence) {
    return switch (place?.kind) {
      null || PlaceKind.other => l10n.coreMoving,
      PlaceKind.home => l10n.simpleAtHome,
      PlaceKind.school => l10n.simpleAtSchool,
      PlaceKind.work => l10n.simpleAtWork,
    };
  }
  final isNow =
      lastSeenAt != null &&
      format.now.difference(lastSeenAt) < const Duration(minutes: 30);
  return place != null && isNow ? words.what : null;
}
