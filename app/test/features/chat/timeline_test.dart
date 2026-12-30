import 'package:fambrella/features/chat/data/chat_providers.dart';
import 'package:flutter_test/flutter_test.dart';

/// Messages of one conversation, one a minute: `m(3)` was written at 09:03.
ChatMessage m(int minute, {String from = 'mehmet', String? id}) => ChatMessage(
  id: id ?? 'm$minute',
  conversationId: 'c',
  fromId: from,
  kind: MessageKind.text,
  body: 'words $minute',
  at: DateTime.utc(2026, 12, 30, 9, minute),
);

/// As the server sends it: the newest first.
Timeline page(Iterable<ChatMessage> messages, {String? before}) =>
    Timeline.fromJson({
      'items': [
        for (final message in messages.toList().reversed) message.toJson(),
      ],
      'nextBefore': before,
    });

List<String> idsOf(Timeline timeline) => [
  for (final message in timeline.messages) message.id,
];

void main() {
  test('a page is read from the bottom up', () {
    final timeline = page([m(1), m(2), m(3)], before: 'x');
    expect(idsOf(timeline), ['m1', 'm2', 'm3']);
    expect(timeline.isComplete, isFalse);
  });

  test('a message finds its place by the time of the server', () {
    final timeline = page([
      m(1),
      m(5),
    ]).withMessage(m(3)).withMessage(m(9)).withMessage(m(7));
    expect(idsOf(timeline), ['m1', 'm3', 'm5', 'm7', 'm9']);
  });

  test('the same message twice is one, and marks only grow', () {
    final read = m(1, from: 'ayse').copyWith(readBy: {'can'});
    final older = m(1, from: 'ayse').copyWith(deliveredTo: {'can', 'zeynep'});
    final timeline = page([
      m(1, from: 'ayse'),
    ]).withMessage(read).withMessage(older);
    expect(timeline.messages, hasLength(1));
    expect(timeline.messages.single.readBy, {'can'});
    expect(timeline.messages.single.deliveredTo, {'can', 'zeynep'});
  });

  test('a deleted message stays deleted, whatever comes late', () {
    final deleted = m(1).deleted(DateTime.utc(2026, 12, 30, 10));
    final timeline = page([m(1)]).withMessage(deleted).withMessage(m(1));
    expect(timeline.messages.single.isDeleted, isTrue);
    expect(timeline.messages.single.body, isNull);
  });

  test('earlier pages stand before, without repeating anything', () {
    final timeline = page([
      m(5),
      m(6),
    ], before: 'a').withEarlier(page([m(3), m(4), m(5)], before: 'b'));
    expect(idsOf(timeline), ['m3', 'm4', 'm5', 'm6']);
    expect(timeline.before, 'b');
  });

  test('after an hour away the newest page joins what was there', () {
    final known = page([
      m(4),
      m(5),
    ], before: 'a').withEarlier(page([m(1), m(2), m(3)]));
    final timeline = known.withNewest(page([m(5), m(6), m(7)], before: 'c'));
    expect(idsOf(timeline), ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);
    expect(timeline.isComplete, isTrue, reason: 'the beginning is known');
  });

  test('when more was written than fits on a page there is no hidden gap', () {
    final known = page([m(1), m(2)]);
    final timeline = known.withNewest(page([m(8), m(9)], before: 'c'));
    expect(idsOf(timeline), ['m8', 'm9']);
    expect(timeline.before, 'c', reason: 'the rest can be asked for');
  });

  test('a message before the first known one waits for its page', () {
    final timeline = page([m(5)], before: 'a').withMessage(m(2));
    expect(idsOf(timeline), ['m5']);
  });

  test('a mark counts for everything before it, but not for the author', () {
    final timeline = page([
      m(1, from: 'ayse'),
      m(2, from: 'can'),
      m(3, from: 'ayse'),
      m(4, from: 'ayse'),
    ]).withMarks('can', read: m(3).at);
    expect(
      [for (final message in timeline.messages) message.readBy.contains('can')],
      [true, false, true, false],
    );
  });

  test('what was written before somebody joined is not marked by them', () {
    final timeline = page([
      m(1, from: 'ayse'),
      m(5, from: 'ayse'),
    ]).withMarks('elif', read: m(9).at, joinedAt: m(3).at);
    expect(timeline.messages.first.readBy, isEmpty);
    expect(timeline.messages.last.readBy, {'elif'});
  });

  test('the phone keeps the last answer and leaves older pages out', () {
    final timeline = page([
      m(5),
      m(6),
    ], before: 'a').withEarlier(page([m(1), m(2)]));
    final kept = Timeline.fromJson(timeline.toJson());
    expect(idsOf(kept), ['m5', 'm6']);
    expect(kept.before, 'a');
  });

  test('two people have the same conversation on both phones', () {
    const ayse = '0b0e7a52-31c4-4d0a-8d8e-5a3f1c2b4d6f';
    const can = 'f2c1d3e4-5a6b-4c7d-9e8f-102938475665';
    // The same example is in the tests of the server.
    expect(directId(ayse, can), '8d1e9e2f-fc22-57dd-9a0b-2e88c89d0c32');
    expect(directId(can, ayse), directId(ayse, can));
  });
}
