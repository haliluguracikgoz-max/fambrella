import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Answers that are sent with one tap. Everybody has their own.
final quickRepliesProvider = cachedRead<List<String>>(
  request: (ref) =>
      ReadRequest('${ref.watch(familyPathProvider)}/quick-replies'),
  decode: (json) => (json! as Json).strings('items'),
);

/// As the server allows it.
const mostQuickReplies = 12;
const longestQuickReply = 60;

Future<void> saveQuickReplies(WidgetRef ref, List<String> replies) => ref
    .read(quickRepliesProvider.notifier)
    .change(
      (_) => replies,
      () => ref.read(apiProvider).put(
        '${ref.read(familyPathProvider)}/quick-replies',
        {'items': replies},
      ),
    );

/// The first ones, also for a phone that has never reached the server.
List<String> firstQuickReplies(L10n l10n) => [
  l10n.chatQuickOnMyWay,
  l10n.chatQuickArrived,
  l10n.chatQuickSoon,
  l10n.chatQuickCallYou,
  l10n.chatQuickOk,
  l10n.chatQuickBusy,
];
