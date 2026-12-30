import 'dart:math' as math;

import 'package:clock/clock.dart';
import 'package:fambrella/features/chat/data/chat_providers.dart';
import 'package:fambrella/features/chat/data/player.dart';
import 'package:fambrella/features/chat/data/talk.dart';
import 'package:fambrella/features/chat/ui/lines.dart';
import 'package:fambrella/features/chat/ui/message_words.dart';
import 'package:fambrella/features/chat/ui/voice_player.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// One message with what stands above and below it: the day, who wrote it, whether it
/// was read.
///
/// In the conversation of the family everybody has a face and a name. Between two people
/// nobody has to be named, so the time stands below, on both sides alike.
class LineView extends StatelessWidget {
  const LineView(
    this.line, {
    required this.talk,
    required this.onHold,
    required this.onRetry,
    super.key,
  });

  final Line line;
  final Talk talk;

  /// The message was held: what can be done with it?
  final ValueChanged<Line> onHold;
  final ValueChanged<Line> onRetry;

  static const _face = 32.0;

  @override
  Widget build(BuildContext context) {
    final hasNote = line.startsDay || line.newCount > 0;
    final isNamed = talk.isFamily && !line.isMine;
    final author =
        talk.authors[line.authorId] ??
        (name: '', colorIndex: 0, photoUrl: null);

    final said = Column(
      crossAxisAlignment: line.isMine
          ? CrossAxisAlignment.end
          : CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (isNamed && line.isFirst)
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 16, 4),
            child: _NameAndTime(name: author.name, at: line.at),
          ),
        Semantics(
          container: true,
          label: context.l10n.chatNameAndTime(
            name: line.isMine
                ? context.l10n.coreNameYou(name: author.name)
                : author.name,
            time: context.format.clock(line.at),
          ),
          onLongPressHint: line.isDeleted ? null : context.l10n.chatOptions,
          child: _Bubble(
            line: line,
            talk: talk,
            onHold: () {
              HapticFeedback.mediumImpact();
              onHold(line);
            },
          ),
        ),
        if (line.isLast && (line.isMine || !talk.isFamily))
          _Foot(line: line, talk: talk, onRetry: () => onRetry(line)),
      ],
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (line.startsDay)
          _Note(context.format.sentence(context.format.day(line.at))),
        if (line.newCount > 0)
          _Note(
            context.l10n.chatNew(n: line.newCount),
            color: context.colors.rain,
            isFirst: !line.startsDay,
          ),
        Padding(
          padding: EdgeInsetsDirectional.only(
            start: FbSpace.margin,
            end: FbSpace.margin,
            top: hasNote
                ? 0
                : line.isFirst
                ? FbSpace.x4
                : FbSpace.x1,
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: line.isMine
                ? MainAxisAlignment.end
                : MainAxisAlignment.start,
            children: [
              if (isNamed) ...[
                if (line.isFirst)
                  FbAvatar(
                    name: author.name,
                    colorIndex: author.colorIndex,
                    photoUrl: author.photoUrl,
                    size: _face,
                  )
                else
                  const SizedBox(width: _face),
                const SizedBox(width: FbSpace.x2),
              ],
              Flexible(
                child: ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: _widest(context)),
                  child: said,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  /// One's own words begin where the names of the others begin, on the line at 76.
  static double _widest(BuildContext context) =>
      math.min(MediaQuery.sizeOf(context).width - 76 - FbSpace.margin, 440);
}

/// "Bugün", "3 yeni mesaj"
class _Note extends StatelessWidget {
  const _Note(this.text, {this.color, this.isFirst = true});

  final String text;
  final Color? color;

  /// Otherwise it stands directly below another one.
  final bool isFirst;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(20, isFirst ? 16 : 0, 20, 16),
    child: Semantics(
      header: true,
      child: Text(
        text,
        textAlign: TextAlign.center,
        style: context.type.caption.tabular.tinted(
          color ?? context.colors.inkSoft,
        ),
      ),
    ),
  );
}

/// Once above everything somebody says in a row. A name that is too long gives way, the
/// time never does.
class _NameAndTime extends StatelessWidget {
  const _NameAndTime({required this.name, required this.at});

  final String name;
  final DateTime at;

  @override
  Widget build(BuildContext context) {
    final caption = context.type.caption;
    return ExcludeSemantics(
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: FbSpace.x2,
        children: [
          Flexible(
            child: Text(
              name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textDirection: directionOf(name, Directionality.of(context)),
              style: caption,
            ),
          ),
          Text(
            context.format.clock(at),
            style: caption.tabular.tinted(context.colors.inkSoft),
          ),
        ],
      ),
    );
  }
}

class _Bubble extends ConsumerWidget {
  const _Bubble({required this.line, required this.talk, required this.onHold});

  final Line line;
  final Talk talk;
  final VoidCallback onHold;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final l10n = context.l10n;
    if (line.isDeleted) {
      return _Trace(line.isMine ? l10n.chatDeletedByMe : l10n.chatDeleted);
    }
    final ink = line.isMine ? c.onCanopy : c.ink;
    final sent = line.sent;
    final voice = line.voice;
    if (voice == null) {
      final body = line.body ?? '';
      if (isOnlyEmoji(body)) {
        return GestureDetector(
          onLongPress: onHold,
          child: Text(
            body.trim(),
            style: context.type.display.copyWith(fontSize: 40, height: 1.2),
          ),
        );
      }
      return _shape(
        c,
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: MessageWords(body, style: context.type.body.tinted(ink)),
        ),
      );
    }
    if (sent != null && voice.mediaId == null) {
      return _Trace(l10n.chatVoiceGone, onHold: onHold);
    }
    final length = Duration(
      seconds: math.max(1, (voice.length.inMilliseconds / 1000).round()),
    );
    return _shape(
      c,
      Semantics(
        label: l10n.chatVoice(length: context.format.spokenDuration(length)),
        child: VoicePlayer(
          conversationId: talk.id,
          id: line.id,
          voice: voice,
          color: ink,
          softColor: line.isMine
              ? c.onCanopy.withValues(alpha: 0.7)
              : c.inkSoft,
          isNew:
              !line.isMine &&
              sent != null &&
              ref.watch(heardProvider.select((heard) => heard.isNew(sent))),
          onLongPress: onHold,
        ),
      ),
    );
  }

  Widget _shape(FbColors c, Widget child) => FbTap(
    onTap: null,
    onLongPress: onHold,
    color: line.isMine ? c.canopy : c.card,
    pressedColor: line.isMine ? c.onCanopy.withValues(alpha: 0.1) : null,
    borderRadius: FbRadius.cardAll,
    child: child,
  );
}

/// What is left of a message that is gone.
class _Trace extends StatelessWidget {
  const _Trace(this.text, {this.onHold});

  final String text;
  final VoidCallback? onHold;

  @override
  Widget build(BuildContext context) => FbTap(
    onTap: null,
    onLongPress: onHold,
    side: BorderSide(color: context.colors.line),
    borderRadius: FbRadius.cardAll,
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Text(
        text,
        style: context.type.body.tinted(context.colors.inkSoft),
      ),
    ),
  );
}

/// The time, and for the last of one's own messages how far it has come. In words,
/// because ticks have to be learnt.
class _Foot extends ConsumerWidget {
  const _Foot({required this.line, required this.talk, required this.onRetry});

  final Line line;
  final Talk talk;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final c = context.colors;
    final caption = context.type.caption.tabular;
    final sent = line.sent;
    final unsent = line.unsent;

    if (sent != null || unsent == null) {
      final reach = sent != null && line.showsState && !line.isDeleted
          ? _reach(l10n, sent)
          : null;
      return Padding(
        padding: const EdgeInsets.only(top: 4),
        child: Text(
          [context.format.clock(line.at), ?reach].join(' · '),
          style: caption.tinted(c.inkSoft),
        ),
      );
    }

    final isOffline = ref.watch(networkProvider).valueOrNull == false;
    return FbLiveBuilder(
      builder: (context) {
        if (unsent.isStuck(clock.now())) {
          // Where nobody can write, the reason stands in the place of the field.
          return talk.isWritable
              ? _Failed(reason: unsent.problem, onRetry: onRetry)
              : Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(l10n.chatFailed, style: caption),
                );
        }
        if (!isOffline) {
          return Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(l10n.chatSending, style: caption.tinted(c.inkSoft)),
          );
        }
        return Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(FbIcons.clock, size: 14, color: c.ink),
              const SizedBox(width: 4),
              Flexible(child: Text(l10n.chatWaiting, style: caption)),
            ],
          ),
        );
      },
    );
  }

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

/// It did not go, why, and the way on. Not in red: nobody is in danger.
class _Failed extends StatelessWidget {
  const _Failed({required this.reason, required this.onRetry});

  /// In the words of the server.
  final String? reason;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final caption = context.type.caption;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (reason != null)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(reason!, textAlign: TextAlign.end, style: caption),
          ),
        FbTap(
          onTap: onRetry,
          borderRadius: FbRadius.fieldAll,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 40),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                const SizedBox(height: 4),
                Text.rich(
                  TextSpan(
                    text: '${l10n.chatFailed} · ',
                    children: [
                      TextSpan(
                        text: l10n.coreRetry,
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                  textAlign: TextAlign.end,
                  style: caption,
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
