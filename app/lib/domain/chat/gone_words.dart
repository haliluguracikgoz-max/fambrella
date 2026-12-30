import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/domain/chat/message.dart';

extension GoneWords on ChatMessage {
  /// What stands in the place of a message that is no longer there. Of one that was taken
  /// away after a report its author reads the same as everybody else.
  String goneIn(L10n l10n, {required bool isMine}) => isRemoved
      ? l10n.chatRemoved
      : isMine
      ? l10n.chatDeletedByMe
      : l10n.chatDeleted;
}
