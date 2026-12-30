import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/chat/data/drafts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show DateFormat;

/// All conversations. Everybody in the family has a row from the first day, so nobody
/// has to look for a button that begins one.
class ChatScreen extends ConsumerWidget {
  /// As a tab.
  const ChatScreen({super.key}) : isTab = true;

  /// Above another page, with the way back. The big-button interface has no tabs.
  const ChatScreen.page({super.key}) : isTab = false;

  final bool isTab;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final talks = ref.watch(talksProvider);
    final answer = ref.watch(conversationsProvider).valueOrNull;
    final title = context.l10n.chatTitle;
    final onRefresh = ref.read(conversationsProvider.notifier).refresh;
    final body = talks == null
        ? const FbSkeletonRows()
        : FbLiveBuilder(
            // "13:58" becomes "Yesterday" by itself.
            every: const Duration(minutes: 1),
            builder: (context) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (answer?.isOffline ?? false)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
                    child: FbOfflineNote(since: answer!.at),
                  ),
                for (final (i, talk) in talks.indexed) ...[
                  if (i > 0) const FbHairline(indent: 76),
                  _TalkRow(talk),
                ],
              ],
            ),
          );
    return isTab
        ? FbPage.root(title: title, onRefresh: onRefresh, body: body)
        : FbPage(title: title, onRefresh: onRefresh, body: body);
  }
}

class _TalkRow extends ConsumerWidget {
  const _TalkRow(this.talk);

  final Talk talk;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final t = context.type;
    final l10n = context.l10n;
    final conversation = talk.conversation;
    final isUnread = conversation.unread > 0;
    final draft = ref.watch(draftProvider(talk.id));
    final unsent = ref.watch(unsentProvider(talk.id)).lastOrNull;
    final last = conversation.last;

    final words = draft.isNotEmpty && !isUnread
        ? l10n.chatDraft(text: _said(context, draft, null))
        : unsent != null
        ? l10n.chatMine(text: _said(context, unsent.body, unsent.voice))
        : last == null
        ? null
        : _lastWords(context, ref, last);

    final when = unsent != null
        ? unsent.isRefused
              ? Text(l10n.chatFailed, style: t.caption)
              : Semantics(
                  label: l10n.chatWaiting,
                  child: Icon(FbIcons.clock, size: 14, color: c.inkSoft),
                )
        : last == null
        ? null
        : Text(
            _when(context.format, last.at),
            style: t.caption.tabular.tinted(c.inkSoft),
          );

    final sign = conversation.muted
        ? Icon(
            FbIcons.bellSlash,
            size: 16,
            color: c.inkSoft,
            semanticLabel: l10n.chatMuted,
          )
        : isUnread
        ? Semantics(
            label: l10n.coreBadge(n: conversation.unread),
            child: DecoratedBox(
              decoration: BoxDecoration(color: c.rain, shape: BoxShape.circle),
              child: const SizedBox.square(dimension: 11),
            ),
          )
        : null;

    final name = isUnread ? t.label : t.body;
    final line =
        MediaQuery.textScalerOf(context).scale(name.fontSize!) * name.height!;
    return MergeSemantics(
      child: Semantics(
        button: true,
        child: FbTap(
          onTap: () => context.push(Links.chat(talk.id)),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 68),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
              child: Row(
                children: [
                  _Face(talk),
                  const SizedBox(width: FbSpace.item),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      spacing: 2,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          spacing: FbSpace.item,
                          children: [
                            Expanded(child: Text(talk.title, style: name)),
                            // Beside the first line of a name that needs two.
                            if (when ?? (words == null ? sign : null)
                                case final beside?)
                              SizedBox(
                                height: line,
                                child: Center(widthFactor: 1, child: beside),
                              ),
                          ],
                        ),
                        if (words != null)
                          Row(
                            spacing: FbSpace.item,
                            children: [
                              Expanded(
                                child: Text(
                                  words,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: t.caption.tinted(
                                    isUnread ? c.ink : c.inkSoft,
                                  ),
                                ),
                              ),
                              ?sign,
                            ],
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  String _lastWords(BuildContext context, WidgetRef ref, ChatMessage last) {
    final l10n = context.l10n;
    final isMine = last.fromId == ref.watch(meProvider)?.id;
    if (last.isDeleted) return isMine ? l10n.chatDeletedByMe : l10n.chatDeleted;
    final text = _said(context, last.body, last.voice);
    if (isMine) return l10n.chatMine(text: text);
    if (!talk.isFamily) return text;
    final member = ref.watch(memberProvider(last.fromId));
    final name = member?.firstName ?? talk.authors[last.fromId]?.name;
    return name == null
        ? text
        : l10n.chatFrom(name: context.format.isolate(name), text: text);
  }

  /// What people write keeps its own direction inside our sentence.
  static String _said(BuildContext context, String? body, VoiceNote? voice) =>
      voice == null
      ? context.format.isolate(_oneLine(body ?? ''))
      : context.l10n.chatVoice(length: context.format.countdown(voice.length));

  static String _oneLine(String text) =>
      text.trim().replaceAll(RegExp(r'\s+'), ' ');

  /// "13:58", "Yesterday", "Mon", "Dec 12"
  static String _when(FbFormat format, DateTime at) {
    final days = DateUtils.dateOnly(
      format.now,
    ).difference(DateUtils.dateOnly(at.toLocal())).inHours;
    return switch ((days / 24).round()) {
      <= 0 => format.clock(at),
      1 => format.sentence(format.day(at)),
      // The day on a calendar is a single letter in Arabic.
      < 7 => format.sentence(
        DateFormat.E(format.language.code).format(at.toLocal()),
      ),
      _ => format.shortDate(at),
    };
  }
}

/// The face of a person, or the umbrella over all of them. Plain: how a phone is doing
/// stands on the map, this page says who wrote.
class _Face extends StatelessWidget {
  const _Face(this.talk);

  final Talk talk;

  static const _size = 44.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    if (talk.isFamily) {
      return DecoratedBox(
        decoration: BoxDecoration(color: c.canopy, shape: BoxShape.circle),
        child: SizedBox.square(
          dimension: _size,
          child: Icon(FbIconsFill.umbrella, color: c.sun),
        ),
      );
    }
    final other = talk.other;
    return FbAvatar(
      name: talk.title,
      colorIndex: other?.colorIndex ?? 0,
      photoUrl: other?.photoUrl,
    );
  }
}
