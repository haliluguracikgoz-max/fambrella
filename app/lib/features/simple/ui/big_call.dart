import 'dart:async';

import 'package:fambrella/features/simple/data/big_calls.dart';
import 'package:fambrella/features/simple/ui/big_page.dart';
import 'package:fambrella/features/simple/ui/big_tile.dart';
import 'package:fambrella/features/simple/ui/big_tiles.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Ara": everybody with a face, a name and where they are. The whole tile calls.
class BigCall extends ConsumerWidget {
  const BigCall({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final people = ref.watch(callableProvider);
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
                  _PersonTile(member, key: ValueKey(member.id)),
              ], highest: 140),
            ),
    );
  }
}

class _PersonTile extends ConsumerWidget {
  const _PersonTile(this.member, {super.key});

  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final t = context.type;
    final c = context.colors;
    // A large name needs its room. The title says that this page is for calling.
    final hasSign = context.textScale <= 1.3;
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

    return BigCard(
      onTap: () => unawaited(call()),
      child: Padding(
        padding: const EdgeInsetsDirectional.only(
          start: 20,
          end: 22,
          top: 12,
          bottom: 12,
        ),
        child: Row(
          spacing: 16,
          children: [
            ExcludeSemantics(
              child: MemberAvatar(member, size: 64, showState: false),
            ),
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  FbWholeWords(child: Text(member.name, style: t.title)),
                  if (where != null)
                    FbWholeWords(
                      child: Text(
                        where,
                        style: t.heading
                            .copyWith(fontWeight: FontWeight.w400)
                            .tinted(c.inkSoft),
                      ),
                    ),
                  if (!hasSign)
                    Semantics(
                      label: l10n.simpleCall,
                      child: const SizedBox.shrink(),
                    ),
                ],
              ),
            ),
            if (hasSign)
              Icon(FbIcons.phone, size: 28, semanticLabel: l10n.simpleCall),
          ],
        ),
      ),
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
