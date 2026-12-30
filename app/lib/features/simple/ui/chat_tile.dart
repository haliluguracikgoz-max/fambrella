import 'dart:async';

import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/simple/data/big_talks.dart';
import 'package:fambrella/features/simple/simple_links.dart';
import 'package:fambrella/features/simple/ui/big_tile.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Mesajlar", with the number of those that wait.
class ChatTile extends ConsumerWidget {
  const ChatTile({required this.isLit, super.key});

  /// Whether what is new may be lit: a dose that waits comes first.
  final bool isLit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unread = ref.watch(unreadProvider);
    // Known before the page opens, which then has the right address from the beginning.
    final talks = ref.watch(bigTalksProvider);
    return BigTile(
      icon: FbIcons.chatCircle,
      label: context.l10n.chatTitle,
      trail: unread == 0
          ? null
          : BigNews(context.l10n.coreBadge(n: unread), isLit: isLit),
      onTap: () => unawaited(
        context.push(
          SimpleLinks.chat(talks == null ? null : talkToOpen(talks)?.id),
        ),
      ),
    );
  }
}
