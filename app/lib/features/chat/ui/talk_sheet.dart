import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/features/chat/data/chat_providers.dart';
import 'package:fambrella/features/chat/data/report.dart';
import 'package:fambrella/features/chat/data/talk.dart';
import 'package:fambrella/features/chat/ui/quick_replies_screen.dart';
import 'package:fambrella/features/chat/ui/report_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

enum _Choice { person, quickReplies, report, block, unblock }

/// Everything one can set in a conversation.
Future<void> showTalkSheet(
  BuildContext context,
  WidgetRef ref,
  Talk talk,
) async {
  FocusManager.instance.primaryFocus?.unfocus();
  final choice = await showFbSheet<_Choice>(
    context,
    builder: (_) => _TalkSheet(talk.id),
  );
  if (choice == null || !context.mounted) return;
  final partner = talk.partner;
  switch (choice) {
    case _Choice.person:
      await context.push(Links.member(partner!.id));
    case _Choice.quickReplies:
      await context.push(quickRepliesPath);
    case _Choice.report:
      await showReportSheet(
        context,
        kind: ReportKind.member,
        targetId: partner!.id,
        hasPhoto: partner.photoUrl != null,
      );
    case _Choice.block:
      await setBlocked(context, ref, talk, blocked: true);
    case _Choice.unblock:
      await setBlocked(context, ref, talk, blocked: false);
  }
}

/// Neither of the two can write to the other in private any more. What protects both,
/// SOS, siren and location, stays as it is, and the question says so.
Future<void> setBlocked(
  BuildContext context,
  WidgetRef ref,
  Talk talk, {
  required bool blocked,
}) async {
  final l10n = context.l10n;
  if (blocked) {
    final isSure = await confirmFb(
      context,
      title: l10n.chatBlockTitle(name: context.format.isolate(talk.title)),
      message: l10n.chatBlockBody,
      action: l10n.chatBlock,
    );
    if (!isSure || !context.mounted) return;
  }
  await _set(context, ref, talk, blocked: blocked);
}

Future<void> _set(
  BuildContext context,
  WidgetRef ref,
  Talk talk, {
  bool? muted,
  bool? blocked,
}) async {
  try {
    await ref
        .read(conversationsProvider.notifier)
        .set(talk.conversation, muted: muted, blocked: blocked);
  } on ApiError catch (e) {
    if (context.mounted) showFbToast(context, e.text(context.l10n));
  }
}

class _TalkSheet extends ConsumerWidget {
  const _TalkSheet(this.id);

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final talk = ref.watch(talkProvider(id));
    if (talk == null) return const SizedBox.shrink();
    final l10n = context.l10n;
    final partner = talk.partner;
    final isBlocked = talk.conversation.blocked;
    void choose(_Choice choice) => Navigator.of(context).pop(choice);
    return FbSheet(
      title: partner == null ? talk.title : null,
      message: talk.isFamily && talk.others.isNotEmpty
          ? context.format.names([
              for (final person in talk.others)
                context.format.isolate(person.firstName),
            ], max: math.max(2, talk.others.length))
          : null,
      children: [
        if (partner != null) ...[
          MemberRow(partner, onTap: () => choose(_Choice.person)),
          const FbHairline(indent: 76),
        ],
        FbGroup(
          children: [
            if (!isBlocked) ...[
              FbSwitchRow(
                icon: FbIcons.bell,
                title: l10n.chatNotifications,
                subtitle: l10n.chatNotificationsHint,
                value: !talk.conversation.muted,
                onChanged: (on) => _set(context, ref, talk, muted: !on),
              ),
              FbRow(
                icon: FbIcons.chatText,
                title: l10n.chatQuickReplies,
                chevron: false,
                onTap: () => choose(_Choice.quickReplies),
              ),
            ],
            if (partner != null) ...[
              FbRow(
                icon: FbIcons.flag,
                title: l10n.chatReport,
                chevron: false,
                onTap: () => choose(_Choice.report),
              ),
              FbRow(
                icon: FbIcons.prohibit,
                title: isBlocked ? l10n.chatUnblock : l10n.chatBlock,
                chevron: false,
                onTap: () =>
                    choose(isBlocked ? _Choice.unblock : _Choice.block),
              ),
            ],
          ],
        ),
      ],
    );
  }
}
