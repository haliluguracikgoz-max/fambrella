import 'dart:async';
import 'dart:math' as math;

import 'package:clock/clock.dart';
import 'package:fambrella/features/chat/data/chat_actions.dart';
import 'package:fambrella/features/chat/data/report.dart';
import 'package:fambrella/features/chat/data/talk.dart';
import 'package:fambrella/features/chat/ui/lines.dart';
import 'package:fambrella/features/chat/ui/message_words.dart';
import 'package:fambrella/features/chat/ui/report_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

enum _Choice { copy, retry, report, deleteForAll, discard }

/// What one can do with a message. It is repeated on top, so that nobody deletes or
/// reports the wrong one.
Future<void> showMessageSheet(
  BuildContext context,
  WidgetRef ref,
  Talk talk,
  Line line,
) async {
  FocusManager.instance.primaryFocus?.unfocus();
  final choice = await showFbSheet<_Choice>(
    context,
    builder: (_) => _MessageSheet(talk: talk, line: line),
  );
  if (choice == null || !context.mounted) return;
  final l10n = context.l10n;
  final actions = ref.read(chatActionsProvider);
  switch (choice) {
    case _Choice.copy:
      await Clipboard.setData(ClipboardData(text: line.body!));
      if (context.mounted) showFbToast(context, l10n.coreCopied);
    case _Choice.retry:
      await actions.retry(line.unsent!);
    case _Choice.discard:
      await actions.discard(line.unsent!);
    case _Choice.report:
      await showReportSheet(
        context,
        kind: ReportKind.message,
        targetId: line.id,
      );
    case _Choice.deleteForAll:
      final isSure = await confirmFb(
        context,
        title: l10n.chatDeleteTitle,
        message: l10n.chatDeleteBody,
        action: l10n.chatDeleteForAll,
        destructive: true,
      );
      if (isSure) await actions.delete(line.sent!);
  }
}

class _MessageSheet extends StatelessWidget {
  const _MessageSheet({required this.talk, required this.line});

  final Talk talk;
  final Line line;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final unsent = line.unsent;
    void choose(_Choice choice) => Navigator.of(context).pop(choice);
    return FbSheet(
      children: [
        const SizedBox(height: 4),
        _Quote(talk: talk, line: line),
        if (line.isMine && talk.isFamily && line.sent != null)
          _Reached(talk: talk, line: line),
        const SizedBox(height: 12),
        FbGroup(
          children: [
            if (line.body != null)
              FbRow(
                icon: FbIcons.copy,
                title: l10n.coreCopy,
                chevron: false,
                onTap: () => choose(_Choice.copy),
              ),
            if (unsent != null) ...[
              if (unsent.isStuck(clock.now()) && talk.isWritable)
                FbRow(
                  icon: FbIcons.arrowClockwise,
                  title: l10n.coreRetry,
                  chevron: false,
                  onTap: () => choose(_Choice.retry),
                ),
              FbRow(
                icon: FbIcons.trash,
                title: l10n.coreDelete,
                chevron: false,
                onTap: () => choose(_Choice.discard),
              ),
            ] else if (line.isMine)
              FbRow(
                icon: FbIcons.trash,
                title: l10n.chatDeleteForAll,
                chevron: false,
                onTap: () => choose(_Choice.deleteForAll),
              )
            else
              FbRow(
                icon: FbIcons.flag,
                title: l10n.chatReport,
                chevron: false,
                onTap: () => choose(_Choice.report),
              ),
          ],
        ),
      ],
    );
  }
}

/// The message itself, a long one only with its beginning.
class _Quote extends StatelessWidget {
  const _Quote({required this.talk, required this.line});

  final Talk talk;
  final Line line;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final l10n = context.l10n;
    final format = context.format;
    final voice = line.voice;
    final name = talk.authors[line.authorId]?.name ?? '';
    final text = voice == null
        ? line.body ?? ''
        : l10n.chatVoice(length: format.countdown(voice.length));
    return Padding(
      padding: FbSpace.page,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: c.ground,
          borderRadius: FbRadius.buttonAll,
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                l10n.chatNameAndTime(
                  name: format.isolate(name),
                  time: format.moment(line.at),
                ),
                style: t.caption.tabular.tinted(c.inkSoft),
              ),
              Text(
                text,
                style: t.body,
                maxLines: 5,
                overflow: TextOverflow.ellipsis,
                textDirection: directionOf(text, Directionality.of(context)),
                textAlign: TextAlign.start,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Who has read one's own words in the family, who has them, and who does not have them
/// yet because their phone is off.
class _Reached extends StatelessWidget {
  const _Reached({required this.talk, required this.line});

  final Talk talk;
  final Line line;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final sent = line.sent!;
    final (readers, holders, waiting) = (<String>[], <String>[], <String>[]);
    for (final person in talk.others) {
      if (person.joinedAt?.isAfter(sent.at) ?? false) continue;
      final list = sent.readBy.contains(person.id)
          ? readers
          : sent.deliveredTo.contains(person.id)
          ? holders
          : waiting;
      list.add(context.format.isolate(person.name));
    }
    String names(List<String> of) =>
        context.format.names(of, max: math.max(2, of.length));
    return Padding(
      padding: const EdgeInsets.fromLTRB(36, 12, 36, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 4,
        children: [
          for (final words in [
            if (readers.isNotEmpty) l10n.chatWhoRead(names: names(readers)),
            if (holders.isNotEmpty) l10n.chatWhoHas(names: names(holders)),
            if (waiting.isNotEmpty) l10n.chatWhoWaits(names: names(waiting)),
          ])
            Text(
              words,
              style: context.type.caption.tinted(context.colors.inkSoft),
            ),
        ],
      ),
    );
  }
}
