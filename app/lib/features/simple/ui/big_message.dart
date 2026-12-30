import 'dart:async';
import 'dart:math' as math;

import 'package:clock/clock.dart';
import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/simple/ui/big_people.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show Bidi;

/// One message in large letters. Links and numbers in it cannot be tapped: whoever
/// writes them may not be who they say, and nobody shall land outside by accident.
class BigMessage extends StatelessWidget {
  const BigMessage(
    this.line, {
    required this.talk,
    required this.onVoiceProblem,
    this.isLit = false,
    super.key,
  });

  final Line line;
  final Talk talk;

  /// This voice is the one to listen to next. Only one thing on a page is lit.
  final bool isLit;

  /// A recording could not be heard, and why.
  final ValueChanged<String> onVoiceProblem;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final card = DecoratedBox(
      decoration: BoxDecoration(
        color: line.isMine ? null : c.card,
        borderRadius: FbRadius.cardAll,
        border: Border.all(color: c.line),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: FbSpace.x2,
          children: [
            _Head(line, talk),
            _Said(line, talk, isLit: isLit, onVoiceProblem: onVoiceProblem),
          ],
        ),
      ),
    );
    if (!line.isMine) return card;
    return Padding(
      // One's own words stand a little further in.
      padding: const EdgeInsetsDirectional.only(start: 32),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [card, if (line.showsState) _State(line, talk)],
      ),
    );
  }
}

/// Who, and when.
class _Head extends StatelessWidget {
  const _Head(this.line, this.talk);

  final Line line;
  final Talk talk;

  @override
  Widget build(BuildContext context) {
    final t = context.type;
    final author = talk.authors[line.authorId];
    final name = line.isMine ? context.l10n.simpleChatMe : author?.name ?? '';
    return Row(
      spacing: FbSpace.item,
      children: [
        if (!line.isMine && context.textScale < 1.5)
          ExcludeSemantics(
            child: FbAvatar(
              name: name,
              colorIndex: author?.colorIndex,
              photoUrl: author?.photoUrl,
              size: 40,
            ),
          ),
        Expanded(
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: FbSpace.item,
            children: [
              FbWholeWords(child: Text(name, style: t.heading)),
              Text(
                context.format.clock(line.at),
                style: t.heading
                    .copyWith(fontWeight: FontWeight.w400)
                    .tabular
                    .tinted(context.colors.inkSoft),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Said extends StatelessWidget {
  const _Said(
    this.line,
    this.talk, {
    required this.isLit,
    required this.onVoiceProblem,
  });

  final Line line;
  final Talk talk;
  final bool isLit;
  final ValueChanged<String> onVoiceProblem;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final gone = context.type.heading
        .copyWith(fontWeight: FontWeight.w400)
        .tinted(context.colors.inkSoft);
    if (line.sent case final sent? when sent.isDeleted) {
      return Text(sent.goneIn(l10n, isMine: line.isMine), style: gone);
    }
    final voice = line.voice;
    if (voice == null) {
      final body = line.body ?? '';
      return FbWholeWords(
        child: Text(
          body,
          // As its first letter runs, whatever the language of the app is.
          textDirection: Bidi.startsWithRtl(body)
              ? TextDirection.rtl
              : Bidi.startsWithLtr(body)
              ? TextDirection.ltr
              : null,
          style: context.type.title.copyWith(fontWeight: FontWeight.w400),
        ),
      );
    }
    if (line.sent != null && voice.mediaId == null) {
      return Text(l10n.chatVoiceGone, style: gone);
    }
    return _Voice(
      line,
      voice,
      talkId: talk.id,
      isLit: isLit,
      onProblem: onVoiceProblem,
    );
  }
}

/// "Dinle", the whole width.
class _Voice extends ConsumerWidget {
  const _Voice(
    this.line,
    this.voice, {
    required this.talkId,
    required this.isLit,
    required this.onProblem,
  });

  final Line line;
  final VoiceNote voice;
  final String talkId;
  final bool isLit;
  final ValueChanged<String> onProblem;

  Future<void> _toggle(BuildContext context, WidgetRef ref) async {
    final l10n = context.l10n;
    final isHeard = await ref
        .read(playerProvider(talkId).notifier)
        .toggle(line.id, mediaId: voice.mediaId);
    if (isHeard || !context.mounted) return;
    final isOffline = ref.read(networkProvider).valueOrNull == false;
    onProblem(isOffline ? l10n.chatVoiceOffline : l10n.chatVoiceFailed);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final l10n = context.l10n;
    final playback = ref.watch(
      playerProvider(
        talkId,
      ).select((now) => now.id == line.id ? now : const Playback()),
    );
    final ink = isLit ? c.onSun : c.ink;
    final style = context.type.heading.tinted(ink);
    return Semantics(
      container: true,
      button: true,
      child: FbTap(
        onTap: () => unawaited(_toggle(context, ref)),
        color: isLit ? c.sun : c.card,
        side: isLit ? BorderSide.none : BorderSide(color: c.line),
        borderRadius: FbRadius.buttonAll,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: FbSize.touchSimple),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
            child: Row(
              spacing: FbSpace.item,
              children: [
                Icon(
                  playback.isPlaying ? FbIconsFill.pause : FbIconsFill.play,
                  size: 32,
                  color: ink,
                ),
                Expanded(
                  // In large text the time stands below the word.
                  child: Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: FbSpace.item,
                    children: [
                      FbWholeWords(
                        child: Text(
                          playback.isPlaying ? l10n.chatPause : l10n.chatPlay,
                          style: style,
                        ),
                      ),
                      Text(
                        context.format.countdown(
                          Duration(
                            milliseconds: math.max(
                              0,
                              (voice.length - playback.position).inMilliseconds,
                            ),
                          ),
                        ),
                        semanticsLabel: context.format.spokenDuration(
                          voice.length,
                        ),
                        style: style
                            .copyWith(fontWeight: FontWeight.w400)
                            .tabular,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// How far my own words have come, and the way on when they did not go.
class _State extends ConsumerWidget {
  const _State(this.line, this.talk);

  final Line line;
  final Talk talk;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final sent = line.sent;
    final unsent = line.unsent;
    if (line.isDeleted) return const SizedBox.shrink();
    if (sent != null) return _words(context, _reach(l10n, sent));
    if (unsent == null) return const SizedBox.shrink();
    final isOffline = ref.watch(networkProvider).valueOrNull == false;
    final actions = ref.read(chatActionsProvider);
    return FbLiveBuilder(
      builder: (context) {
        if (!unsent.isStuck(clock.now())) {
          return _words(
            context,
            isOffline ? l10n.chatWaiting : l10n.chatSending,
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: FbSpace.item,
          children: [
            _words(
              context,
              [l10n.chatFailed, ?unsent.problem].join('. '),
              isImportant: true,
            ),
            if (talk.isWritable)
              FbButton.outline(
                l10n.coreRetry,
                tall: true,
                onPressed: () => unawaited(actions.retry(unsent)),
              ),
            FbButton.outline(
              l10n.coreDelete,
              tall: true,
              onPressed: () => unawaited(actions.discard(unsent)),
            ),
          ],
        );
      },
    );
  }

  Widget _words(
    BuildContext context,
    String text, {
    bool isImportant = false,
  }) => Padding(
    padding: const EdgeInsets.only(top: FbSpace.x2),
    child: Text(
      text,
      textAlign: TextAlign.end,
      style: context.type.heading
          .copyWith(fontWeight: FontWeight.w400)
          .tinted(isImportant ? context.colors.ink : context.colors.inkSoft),
    ),
  );

  String _reach(L10n l10n, ChatMessage sent) {
    final (:reach, :readers, :byAll) = reachOf(
      sent,
      others: [
        for (final person in talk.others)
          (id: person.id, joinedAt: person.joinedAt),
      ],
    );
    return switch (reach) {
      Reach.sent => l10n.chatSent,
      Reach.delivered => l10n.chatDelivered,
      Reach.read when !talk.isFamily => l10n.chatRead,
      Reach.read when byAll => l10n.chatReadByAll,
      Reach.read => l10n.chatReadBy(n: readers),
    };
  }
}

/// Somewhere else something new was said. One tap leads there. It is lit unless a voice
/// on this page comes first.
class BigNewsBanner extends StatelessWidget {
  const BigNewsBanner(
    this.talk, {
    required this.isLit,
    required this.onTap,
    super.key,
  });

  final Talk talk;
  final bool isLit;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      child: FbTap(
        onTap: onTap,
        color: isLit ? c.sun : c.card,
        side: isLit ? BorderSide.none : BorderSide(color: c.line),
        borderRadius: FbRadius.cardAll,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: FbSize.touchSimple),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
            child: Row(
              spacing: FbSpace.item,
              children: [
                ExcludeSemantics(child: TalkFace(talk, size: 44)),
                Expanded(
                  child: FbWholeWords(
                    child: Text(
                      context.l10n.simpleChatElsewhere(
                        name: context.format.isolate(talk.title),
                      ),
                      style: context.type.heading.tinted(
                        isLit ? c.onSun : c.ink,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
