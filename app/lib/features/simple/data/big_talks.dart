import 'package:collection/collection.dart';
import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/modules/modules.dart';

/// Everybody one can write to or has heard from, in the order of the messages page.
/// Whoever was blocked with the ordinary pages stays away here too. Null until the phone
/// or the server has said where something is waiting.
final bigTalksProvider = Provider.autoDispose<List<Talk>?>((ref) {
  final hasAnswer = ref.watch(
    conversationsProvider.select((now) => now.hasValue || now.hasError),
  );
  if (!hasAnswer) return null;
  return ref
      .watch(talksProvider)
      ?.where(
        (talk) =>
            !talk.conversation.blocked &&
            (talk.isWritable || talk.conversation.last != null),
      )
      .toList();
});

/// What "Mesajlar" opens: where the newest unread message is, otherwise where something
/// was said last, otherwise the family.
Talk? talkToOpen(List<Talk> talks) {
  final spoken = talks
      .where((talk) => talk.conversation.last != null)
      .sortedBy<DateTime>((talk) => talk.conversation.last!.at);
  return spoken.lastWhereOrNull(hasNews) ??
      spoken.lastOrNull ??
      talks.firstOrNull;
}

/// Something in it waits to be read. Muted conversations wait quietly.
bool hasNews(Talk talk) =>
    talk.conversation.unread > 0 && !talk.conversation.muted;

/// One conversation as large lines, oldest first: what was said last, and everything
/// that is new.
typedef BigLines = ({List<Line> lines, bool hasEarlier});

/// Everything from [firstId] on, or the last three.
BigLines linesFrom(
  List<Line> all, {
  required String? firstId,
  required bool isComplete,
}) {
  final first = all.indexWhere((line) => line.id == firstId);
  final from = first >= 0 ? first : (all.length < 3 ? 0 : all.length - 3);
  return (lines: all.sublist(from), hasEarlier: from > 0 || !isComplete);
}

/// Fambrella is off on the phone of the other one: what is said waits until they open it
/// again.
bool isWaitedFor(Talk talk) => talk.partner?.hearsNothing ?? false;

/// The same for everybody who could read it, also in the conversation of the family.
bool nobodySees(Talk talk) =>
    talk.others.isNotEmpty && talk.others.every((one) => one.hearsNothing);

/// The id of a message that came back because nobody can write there any more. It says so
/// only once, so whoever sends has to listen before.
final refusedForGoodProvider = StreamProvider.autoDispose<String>(
  (ref) => ref
      .watch(outboxProvider.notifier)
      .results
      .where((result) => result.error?.code == ApiErrorCode.forbidden)
      .map((result) => result.item.id),
);

/// The one voice of a page that is lit, or none. First what [isNew] here, then what
/// waits elsewhere, then the last one that nobody has listened to on this phone.
({String? id, bool isNew}) voiceToHear(
  List<Line> lines, {
  required bool Function(ChatMessage message) isUnheard,
  required bool hasNewsElsewhere,
}) {
  bool waits(Line line) =>
      !line.isMine &&
      line.voice?.mediaId != null &&
      line.sent != null &&
      isUnheard(line.sent!);
  final fresh = lines
      .skipWhile((line) => line.newCount == 0)
      .firstWhereOrNull(waits);
  if (fresh != null) return (id: fresh.id, isNew: true);
  final last = hasNewsElsewhere ? null : lines.lastWhereOrNull(waits);
  return (id: last?.id, isNew: false);
}
