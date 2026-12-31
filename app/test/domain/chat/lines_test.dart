import 'package:fambrella/domain/chat/chat.dart';
import 'package:flutter_test/flutter_test.dart';

/// Written on Wednesday at 9 o'clock and [minute] minutes.
ChatMessage said(
  String from,
  int minute, {
  Set<String> has = const {},
  Set<String> read = const {},
}) => ChatMessage(
  id: '$from$minute',
  conversationId: 'c',
  fromId: from,
  kind: MessageKind.text,
  body: 'words',
  at: DateTime(2026, 12, 30, 9, minute),
  deliveredTo: has,
  readBy: read,
);

UnsentMessage unsent(String id, {bool isRefused = false}) => UnsentMessage(
  id: id,
  kind: MessageKind.text,
  body: 'words',
  writtenAt: DateTime(2026, 12, 30, 9, 30),
  isRefused: isRefused,
);

void main() {
  test('what somebody says in a row is one turn', () {
    final lines = linesOf(
      myId: 'ayse',
      messages: [
        said('mehmet', 0),
        said('mehmet', 1),
        said('can', 2),
        // After a while it is something new.
        said('can', 20),
      ],
    );
    expect(
      [for (final line in lines) (line.isFirst, line.isLast)],
      [(true, false), (false, true), (true, true), (true, true)],
    );
  });

  test('the name of the day stands above its first message only', () {
    final yesterday = ChatMessage(
      id: 'y',
      conversationId: 'c',
      fromId: 'can',
      kind: MessageKind.text,
      at: DateTime(2026, 12, 29, 23, 59),
    );
    final lines = linesOf(
      myId: 'ayse',
      messages: [yesterday, said('can', 0), said('can', 1)],
    );
    expect([for (final line in lines) line.startsDay], [true, true, false]);
  });

  test('the state stands below the last of my own messages', () {
    final lines = linesOf(
      myId: 'ayse',
      messages: [said('ayse', 0), said('ayse', 9), said('can', 10)],
    );
    expect([for (final line in lines) line.showsState], [false, true, false]);
  });

  test('what waits comes last, and what arrived keeps saying how far', () {
    final lines = linesOf(
      myId: 'ayse',
      messages: [said('ayse', 29)],
      unsent: [unsent('no', isRefused: true), unsent('wait')],
    );
    expect(
      [for (final line in lines) (line.id, line.isLast, line.showsState)],
      [('ayse29', false, true), ('no', true, true), ('wait', true, true)],
    );
  });

  test('a message that has just arrived is not shown twice', () {
    final lines = linesOf(
      myId: 'ayse',
      messages: [said('ayse', 0)],
      unsent: [unsent('ayse0')],
    );
    expect(lines, hasLength(1));
    expect(lines.single.sent, isNotNull);
  });

  test('new messages are announced above the first of them', () {
    final messages = [
      said('can', 0, read: {'ayse'}),
      said('can', 1),
      said('mehmet', 2),
    ];
    final unread = unreadIn(messages, myId: 'ayse');
    expect([for (final one in unread) one.id], ['can1', 'mehmet2']);

    final lines = linesOf(
      myId: 'ayse',
      messages: messages,
      firstNew: unread.first.id,
      newCount: unread.length,
    );
    expect([for (final line in lines) line.newCount], [0, 2, 0]);
    // Name and time stand below the announcement again.
    expect(lines[1].isFirst, isTrue);
  });

  test('whoever answers has read what came before', () {
    final messages = [said('can', 0), said('ayse', 1)];
    expect(unreadIn(messages, myId: 'ayse'), isEmpty);
  });

  test(
    'what one has answered elsewhere is still to be marked, as often as it counts',
    () {
      final messages = [said('mehmet', 0), said('can', 1), said('ayse', 2)];
      ChatMessage? toRead(int unread, [List<ChatMessage>? list]) =>
          newestToRead(list ?? messages, myId: 'ayse', unread: unread);
      expect(toRead(0), isNull);
      expect(toRead(2)?.id, 'can1');
      expect(toRead(0, [...messages, said('can', 3)])?.id, 'can3');
      expect(toRead(1, [said('ayse', 0)]), isNull);
    },
  );

  group('how far a message has come', () {
    const others = [
      (id: 'mehmet', joinedAt: null),
      (id: 'zeynep', joinedAt: null),
      (id: 'can', joinedAt: null),
    ];
    Reach reach({Set<String> has = const {}, Set<String> read = const {}}) =>
        reachOf(
          said('ayse', 0, has: has, read: read),
          others: others,
        ).reach;

    test('it has arrived when everybody has it', () {
      expect(reach(), Reach.sent);
      expect(reach(has: {'mehmet', 'can'}), Reach.sent);
      expect(reach(has: {'mehmet', 'can', 'zeynep'}), Reach.delivered);
    });

    test('it is read from the first reader on, and says when by all', () {
      final some = reachOf(said('ayse', 0, read: {'can'}), others: others);
      expect((some.reach, some.readers, some.byAll), (Reach.read, 1, false));
      final all = reachOf(
        said('ayse', 0, read: {'can', 'mehmet', 'zeynep'}),
        others: others,
      );
      expect((all.readers, all.byAll), (3, true));
    });

    test('whoever joined later is not waited for', () {
      final answer = reachOf(
        said('ayse', 0, has: {'can'}),
        others: [
          (id: 'can', joinedAt: null),
          (id: 'elif', joinedAt: DateTime(2026, 12, 30, 9, 5)),
        ],
      );
      expect(answer.reach, Reach.delivered);
    });

    test('alone in the family nobody has it', () {
      expect(reachOf(said('ayse', 0), others: const []).reach, Reach.sent);
    });
  });
}
