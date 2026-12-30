import 'package:fambrella/features/chat/ui/chat_screen.dart';
import 'package:fambrella/features/chat/ui/conversation_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Messages: one conversation for the family, private ones between two people.
final chatModule = FeatureModule(
  name: 'chat',
  tab: FeatureTab(
    tab: FbTab.messages,
    route: GoRoute(path: Links.messages, builder: (_, _) => const ChatScreen()),
  ),
  routes: [
    GoRoute(
      path: '/chat/:id',
      builder: (_, state) =>
          ConversationScreen(id: state.pathParameters['id']!),
    ),
  ],
);
