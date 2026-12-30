import 'package:fambrella/features/chat/data/chat_actions.dart';
import 'package:fambrella/features/chat/data/chat_providers.dart';
import 'package:fambrella/features/chat/data/recordings.dart';
import 'package:fambrella/features/chat/data/report.dart';
import 'package:fambrella/features/chat/data/talk.dart';
import 'package:fambrella/features/chat/ui/chat_screen.dart';
import 'package:fambrella/features/chat/ui/conversation_screen.dart';
import 'package:fambrella/features/chat/ui/quick_replies_screen.dart';
import 'package:fambrella/features/chat/ui/report_sheet.dart';
import 'package:fambrella/features/chat/ui/talk_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// The list of conversations above another page.
const _talksPath = '/talks';

/// Messages: one conversation for the family, private ones between two people. Also
/// reporting and blocking, which Google Play asks of every app with a chat.
final chatModule = FeatureModule(
  name: 'chat',
  tab: FeatureTab(
    tab: FbTab.messages,
    route: GoRoute(path: Links.messages, builder: (_, _) => const ChatScreen()),
    badge: (ref) => ref.watch(unreadProvider),
  ),
  routes: [
    GoRoute(path: _talksPath, builder: (_, _) => const ChatScreen.page()),
    GoRoute(
      path: '/chat/:id',
      builder: (_, state) {
        final id = state.pathParameters['id']!;
        return ConversationScreen(key: ValueKey(id), id: id);
      },
    ),
    GoRoute(
      path: quickRepliesPath,
      builder: (_, _) => const QuickRepliesScreen(),
    ),
  ],
  personActions: [
    PersonAction.quick(
      order: 20,
      icon: FbIcons.chatCircle,
      label: (l10n) => l10n.chatMessage,
      onPressed: (context, ref, member) {
        final id = _privateTalk(ref, member);
        if (id != null) context.push(Links.chat(id));
      },
    ),
    PersonAction.row(
      order: 900,
      icon: FbIcons.flag,
      label: (l10n) => l10n.chatReport,
      onPressed: (context, _, member) => showReportSheet(
        context,
        kind: ReportKind.member,
        targetId: member.id,
        hasPhoto: member.photoUrl != null,
      ),
    ),
    PersonAction.row(
      order: 910,
      icon: FbIcons.prohibit,
      label: (l10n) => l10n.chatBlock,
      value: (context, ref, member) {
        final id = _privateTalk(ref, member);
        final talk = id == null ? null : ref.watch(talkProvider(id));
        return talk?.conversation.blocked ?? false
            ? context.l10n.chatIsBlocked
            : null;
      },
      onPressed: (context, ref, member) {
        final id = _privateTalk(ref, member);
        final talk = id == null ? null : ref.read(talkProvider(id));
        if (talk == null) return;
        setBlocked(context, ref, talk, blocked: !talk.conversation.blocked);
      },
    ),
  ],
  simpleTiles: [
    SimpleTile(
      order: 30,
      icon: FbIcons.chatCircle,
      label: (l10n) => l10n.chatTitle,
      detail: (context, ref) => switch (ref.watch(unreadProvider)) {
        0 => null,
        final n => context.l10n.coreBadge(n: n),
      },
      onPressed: (context, _) => context.push(_talksPath),
    ),
  ],
  onStart: (ref) async {
    ref.listen(chatHousekeepingProvider, (_, _) {});
    await ref
        .read(recordingsProvider)
        .tidy(
          waiting: {for (final item in ref.read(outboxProvider).items) item.id},
        );
  },
  onSignedOut: (ref) => ref.read(recordingsProvider).clear(),
);

String? _privateTalk(WidgetRef ref, Member member) {
  final me = ref.read(meProvider);
  return me == null ? null : directId(me.id, member.id);
}
