import 'dart:async';

import 'package:fambrella/features/chat/data/drafts.dart';
import 'package:fambrella/features/chat/ui/line_view.dart';
import 'package:fambrella/features/chat/ui/message_list.dart';
import 'package:fambrella/features/chat/ui/talk_bar.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../domain/chat/chat_samples.dart';

final _zeynep = withAyse('zeynep');
final _toZeynep = '${conversation(_zeynep)}/messages';

/// Everything that is written about messages below them, for example "Okundu".
Finder _foot(String words) => find.textContaining(words, findRichText: true);

Finder _line(String id) => find.byWidgetPredicate(
  (widget) => widget is LineView && widget.line.id == id,
);

Future<void> _write(WidgetTester tester, TestApp app, String text) async {
  await tester.enterText(find.byType(TextField), text);
  await tester.pump();
  await tester.tap(find.bySemanticsLabel(app.l10n.chatSend));
  await tester.settle();
}

Future<void> _open(WidgetTester tester, TestApp app, String id) async {
  await app.open(tester, path: Links.chat(id));
  await tester.settle();
}

/// A long evening: [count] messages of Can, one a minute, already read.
List<Json> _evening(int count, {int from = 0, bool read = true}) => [
  for (var i = from; i < from + count; i++)
    messageJson(
      'e$i',
      from: 'can',
      at: timeToJson(DateTime(2026, 12, 29, 18).add(Duration(minutes: i))),
      body: 'Satır $i',
      read: read ? ['ayse'] : [],
    ),
];

void main() {
  testApp('a message is there at once and says how far it has come', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, _zeynep);
    await tester.enterText(find.byType(TextField), 'Seni kapıdan alırım');
    await tester.pump();
    await tester.tap(find.bySemanticsLabel(app.l10n.chatSend));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.text('Seni kapıdan alırım', findRichText: true), findsOne);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      '',
    );

    await tester.settle();
    expect(_foot(app.l10n.chatSent), findsOne);
    final sent = app.server.called('POST $_toZeynep').single;
    expect((sent.body! as Json)['body'], 'Seni kapıdan alırım');

    final now = timeToJson(shotTime.add(const Duration(minutes: 1)));
    app.server.emit('chat.status', {
      'conversationId': _zeynep,
      'memberId': 'zeynep',
      'deliveredUpTo': now,
      'readUpTo': null,
    });
    await tester.settle();
    expect(_foot(app.l10n.chatDelivered), findsOne);

    app.server.emit('chat.status', {
      'conversationId': _zeynep,
      'memberId': 'zeynep',
      'deliveredUpTo': now,
      'readUpTo': now,
    });
    await tester.settle();
    expect(_foot(app.l10n.chatRead), findsOne, reason: 'only the last one');
  });

  testApp('their Fambrella is off: said at the top, and nothing has arrived', (
    tester,
    app,
  ) async {
    teachChat(app);
    app.server
      ..answer(
        'GET $familyPath',
        familyJson(
          change: {
            'zeynep': {
              'presence': presenceJson(
                'paused',
                seen: const Duration(days: 2),
                off: true,
              ),
            },
          },
        ),
      )
      ..answer(
        'GET $familyPath/locations',
        locationsJson(hidden: {'zeynep': 'no_data'}),
      );
    await _open(tester, app, _zeynep);
    expect(find.text('Fambrella telefonunda kapalı, 2 gündür'), findsOne);
    expect(
      tester
          .widget<FbAvatar>(
            find.descendant(
              of: find.byType(TalkBar),
              matching: find.byType(FbAvatar),
            ),
          )
          .state,
      FbPersonState.paused,
    );
    await _write(tester, app, 'Orada mısın?');
    expect(_foot(app.l10n.chatSent), findsOne);
    expect(_foot(app.l10n.chatDelivered), findsNothing);
  });

  testApp('without internet it waits, says so, and goes once', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, _zeynep);
    app.setOnline(false);
    await tester.settle();
    expect(find.text(app.l10n.chatOffline), findsOne);
    await _write(tester, app, 'Geç kalma');
    expect(find.text(app.l10n.chatWaiting), findsOne);
    expect(
      _foot(app.l10n.chatRead),
      findsOne,
      reason: 'the one before says how far it has come',
    );
    expect(app.server.called('POST $_toZeynep'), isEmpty);

    app.setOnline(true);
    await tester.pump(const Duration(seconds: 3));
    await tester.settle();
    expect(find.text(app.l10n.chatWaiting), findsNothing);
    expect(_foot(app.l10n.chatSent), findsOne);
    expect(app.server.called('POST $_toZeynep'), hasLength(1));
    expect(find.text('Geç kalma', findRichText: true), findsOne);
  });

  testApp('the answer is lost: sent twice, there once', (tester, app) async {
    teachChat(app);
    var tries = 0;
    app.server.on('POST $_toZeynep', (request) {
      final body = request.body! as Json;
      // The server had it the first time already and answers the same again.
      if (tries++ == 0) throw const LostAnswer();
      return messageJson(
        body.str('id'),
        to: _zeynep,
        from: 'ayse',
        at: timeToJson(shotTime),
        body: body.str('body'),
      );
    });
    await _open(tester, app, _zeynep);
    await _write(tester, app, 'Bir kere');
    await tester.pump(const Duration(seconds: 5));
    await tester.settle();
    final calls = app.server.called('POST $_toZeynep');
    expect(calls, hasLength(2));
    expect({
      for (final call in calls) (call.body! as Json)['id'],
    }, hasLength(1));
    expect(find.text('Bir kere', findRichText: true), findsOne);
  });

  testApp('the server says no: its reason and the way on stand there', (
    tester,
    app,
  ) async {
    teachChat(app);
    app.server.on(
      'POST $_toZeynep',
      (_) => throw const FakeError(
        403,
        'forbidden',
        message: 'Hesabın incelendiği için şu an yazamazsın.',
      ),
    );
    await _open(tester, app, _zeynep);
    await _write(tester, app, 'Merhaba');
    expect(find.text('Hesabın incelendiği için şu an yazamazsın.'), findsOne);
    expect(_foot(app.l10n.chatFailed), findsOne);

    teachChat(app);
    await tester.tap(_foot(app.l10n.chatFailed));
    await tester.settle();
    expect(_foot(app.l10n.chatFailed), findsNothing);
    expect(_foot(app.l10n.chatSent), findsOne);
  });

  testApp(
    'a long notice in large type leaves the loading bubbles what remains',
    look: const Look(
      language: FbLanguage.ar,
      textScale: 2,
      size: Size(360, 640),
    ),
    (tester, app) async {
      teachChat(app);
      app.server
        ..answer(
          'GET $familyPath/conversations',
          listToJson([
            conversationJson(familyId, notice: 'لا يمكنك الكتابة الآن. ' * 12),
          ]),
        )
        ..on(
          'GET ${conversation(familyId)}/messages',
          (_) => Completer<Json>().future,
        );
      await _open(tester, app, familyId);
      expect(find.byType(FbSkeletonPulse), findsWidgets);
    },
  );

  testApp('an account we have limited reads why, and what the others write', (
    tester,
    app,
  ) async {
    const reason =
        'Bir bildirim yüzünden hesabını kısıtladık. Bir yanlışlık varsa '
        'support@example.com adresine yaz.';
    teachChat(app);
    await _open(tester, app, _zeynep);
    app.server
      ..on(
        'POST $_toZeynep',
        (_) => throw const FakeError(403, 'forbidden', message: reason),
      )
      ..answer(
        'GET $familyPath/conversations',
        listToJson([conversationJson(familyId, notice: reason)]),
      );
    await _write(tester, app, 'Merhaba');
    await tester.settle();
    expect(find.byType(TextField), findsNothing);
    expect(find.text(reason, findRichText: true), findsOne);
    expect(_foot(app.l10n.chatFailed), findsOne);
    expect(_foot(app.l10n.coreRetry), findsNothing);

    arrive(
      app,
      messageJson(
        'new',
        to: _zeynep,
        from: 'zeynep',
        at: at(9, 41),
        body: 'Antrenman bitti',
      ),
    );
    await tester.settle();
    expect(find.text('Antrenman bitti', findRichText: true), findsOne);

    // Also where nobody has written yet, and the field is back when we lift it.
    app.router.push(Links.chat(withAyse('kemal'))).ignore();
    await tester.settle();
    expect(find.text(reason, findRichText: true), findsOne);
    teachChat(app);
    app.server.emit('family.changed', const {});
    await tester.settle();
    expect(find.byType(TextField), findsOne);
  });

  testApp('after a day of waiting nobody pretends that it will go', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, _zeynep);
    app.setOnline(false);
    await tester.pump();
    await _write(tester, app, 'Bekliyorum');
    await tester.pump(const Duration(hours: 24, minutes: 1));
    await tester.settle();
    expect(find.text(app.l10n.chatWaiting), findsNothing);
    expect(_foot(app.l10n.chatFailed), findsOne);
    app.router.go(Links.messages);
    await tester.settle();
    expect(find.text(app.l10n.chatFailed), findsOne, reason: 'the list too');
    app.router.push(Links.chat(_zeynep)).ignore();
    await tester.settle();

    // "Fetch me from the station" must not appear a day later as if it were said now.
    app.setOnline(true);
    await tester.settle();
    expect(app.server.called('POST $_toZeynep'), isEmpty);
    await tester.tap(_foot(app.l10n.chatFailed));
    await tester.settle();
    expect(app.server.called('POST $_toZeynep'), hasLength(1));
    expect(_foot(app.l10n.chatFailed), findsNothing);
    expect(_foot(app.l10n.chatSent), findsOne);
  });

  testApp('after a day of waiting it can also be thrown away', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, _zeynep);
    app.setOnline(false);
    await tester.pump();
    await _write(tester, app, 'Bekliyorum');
    await tester.pump(const Duration(hours: 24, minutes: 1));
    await tester.settle();
    await tester.longPress(find.text('Bekliyorum', findRichText: true));
    await tester.settle();
    expect(find.text(app.l10n.coreRetry), findsOne);
    await tester.tap(find.text(app.l10n.coreDelete));
    await tester.settle();
    app.setOnline(true);
    await tester.pump(const Duration(seconds: 3));
    await tester.settle();
    expect(find.text('Bekliyorum', findRichText: true), findsNothing);
    expect(app.read(unsentProvider(_zeynep)), isEmpty);
    expect(app.server.called('POST $_toZeynep'), isEmpty);
  });

  testApp('it had arrived, only the answer never came: nothing has failed', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, _zeynep);
    app.server.on('POST $_toZeynep', (_) => throw const LostAnswer());
    await _write(tester, app, 'Uçak kalkıyor');
    final message = app.server.called('POST $_toZeynep').single.body! as Json;
    app.setOnline(false);
    await tester.pump(const Duration(hours: 24, minutes: 1));
    app.setOnline(true);
    await tester.pump(const Duration(seconds: 3));
    await tester.settle();
    expect(app.read(unsentProvider(_zeynep)).single.isRefused, isTrue);

    arrive(
      app,
      messageJson(
        message.str('id'),
        to: _zeynep,
        from: 'ayse',
        at: at(9, 41),
        body: 'Uçak kalkıyor',
      ),
    );
    await tester.settle();
    expect(app.read(unsentProvider(_zeynep)), isEmpty);
    expect(_foot(app.l10n.chatFailed), findsNothing);
    expect(find.text('Uçak kalkıyor', findRichText: true), findsOne);
  });

  testApp('what my other phone writes appears here as my own', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, _zeynep);
    arrive(
      app,
      messageJson(
        'other',
        to: _zeynep,
        from: 'ayse',
        at: timeToJson(shotTime),
        body: 'Tabletten yazdım',
      ),
    );
    await tester.settle();
    expect(tester.widget<LineView>(_line('other')).line.isMine, isTrue);
  });

  testApp('new messages are announced once and marked as read once', (
    tester,
    app,
  ) async {
    teachChat(
      app,
      messages: {
        familyId: [
          messageJson(
            'old',
            from: 'can',
            at: at(7, 0),
            body: 'a',
            read: ['ayse'],
          ),
          messageJson('new1', from: 'can', at: at(9, 0), body: 'b'),
          messageJson('new2', from: 'nermin', at: at(9, 1), body: 'c'),
        ],
      },
    );
    await _open(tester, app, familyId);
    expect(find.text(app.l10n.chatNew(n: 2)), findsOne);
    await tester.pump(const Duration(seconds: 1));
    await tester.settle();
    final read = 'POST ${conversation(familyId)}/read';
    expect(app.server.called(read).single.body, {'messageId': 'new2'});
    // It stays for as long as the person is here, and what comes now is not in it.
    arrive(app, messageJson('now', from: 'can', at: at(9, 41), body: 'd'));
    await tester.pump(const Duration(seconds: 1));
    await tester.settle();
    expect(find.text(app.l10n.chatNew(n: 2)), findsOne);
    expect(app.server.called(read).last.body, {'messageId': 'now'});
    expect(app.server.called(read), hasLength(2));
  });

  testApp('what the server counts as new again is read again, once', (
    tester,
    app,
  ) async {
    // After a silent SOS, see `letGo` in marks.ts. This phone still knows it as read.
    teachChat(
      app,
      messages: {familyId: _evening(3)},
      conversations: [conversationJson(familyId, unread: 2)],
    );
    await _open(tester, app, familyId);
    await tester.pump(const Duration(seconds: 1));
    await tester.settle();
    final read = 'POST ${conversation(familyId)}/read';
    expect(app.server.called(read).single.body, {'messageId': 'e2'});
  });

  testApp('whoever writes has read what stands above, and no more than that', (
    tester,
    app,
  ) async {
    teachChat(
      app,
      messages: {familyId: _evening(2, read: false)},
      conversations: [conversationJson(familyId, unread: 2)],
    );
    final path = conversation(familyId);
    await _open(tester, app, familyId);
    // Sooner than the page itself says that it was seen, and without internet.
    app.setOnline(false);
    await tester.enterText(find.byType(TextField), 'Geliyorum');
    await tester.pump();
    await tester.tap(find.bySemanticsLabel(app.l10n.chatSend));
    await tester.pump();
    expect(app.read(unreadProvider), 0);
    // Written meanwhile by somebody else: this phone has not seen it.
    app.server.answer(
      'GET $path/messages',
      messagesJson([
        ..._evening(2, read: false),
        messageJson('late', from: 'can', at: at(9, 41), body: 'Acele et'),
      ]),
    );
    app.setOnline(true);
    await tester.pump(const Duration(seconds: 3));
    await tester.settle();
    expect(app.server.called('POST $path/messages'), hasLength(1));
    expect(app.server.called('POST $path/read').first.body, {
      'messageId': 'e1',
    });
  });

  testApp('nothing is marked as read behind another page', (tester, app) async {
    teachChat(app, messages: {familyId: _evening(2)});
    await _open(tester, app, familyId);
    await tester.pump(const Duration(seconds: 1));
    app.server.requests.clear();
    app.router.push(Links.chat(_zeynep)).ignore();
    await tester.settle();
    arrive(app, messageJson('now', from: 'can', at: at(9, 41), body: 'd'));
    await tester.pump(const Duration(seconds: 2));
    final read = 'POST ${conversation(familyId)}/read';
    expect(app.server.called(read), isEmpty);

    app.router.pop();
    await tester.settle();
    await tester.pump(const Duration(seconds: 1));
    expect(app.server.called(read), hasLength(1));
  });

  testApp('whoever reads further up is left in peace', (tester, app) async {
    teachChat(app, messages: {familyId: _evening(60)});
    await _open(tester, app, familyId);
    await tester.drag(find.byType(MessageList), const Offset(0, 900));
    await tester.settle();
    final place = tester.getTopLeft(find.text('Satır 40', findRichText: true));

    arrive(app, messageJson('n1', from: 'can', at: at(9, 41), body: 'Yeni'));
    arrive(app, messageJson('n2', from: 'can', at: at(9, 41), body: 'Yeni 2'));
    await tester.settle();
    expect(
      tester.getTopLeft(find.text('Satır 40', findRichText: true)),
      place,
      reason: 'nothing on the screen has moved',
    );
    final button = find.bySemanticsLabel(RegExp(app.l10n.chatToNewest));
    expect(find.descendant(of: button, matching: find.text('2')), findsOne);

    await tester.tap(button);
    await tester.settle();
    expect(find.text('Yeni 2', findRichText: true), findsOne);
    expect(find.bySemanticsLabel(RegExp(app.l10n.chatToNewest)), findsNothing);
  });

  testApp('what comes just as somebody moves away does not pull them back', (
    tester,
    app,
  ) async {
    teachChat(app, messages: {familyId: _evening(60)});
    await _open(tester, app, familyId);
    await tester.drag(find.byType(MessageList), const Offset(0, 900));
    arrive(app, messageJson('n1', from: 'can', at: at(9, 41), body: 'Yeni'));
    await tester.settle();
    final button = find.bySemanticsLabel(RegExp(app.l10n.chatToNewest));
    expect(find.descendant(of: button, matching: find.text('1')), findsOne);
    expect(find.text('Yeni', findRichText: true), findsNothing);
  });

  testApp('a new message pushes the others up while one is there', (
    tester,
    app,
  ) async {
    teachChat(app, messages: {familyId: _evening(40)});
    await _open(tester, app, familyId);
    final before = tester.getBottomLeft(_line('e39')).dy;
    arrive(app, messageJson('n', from: 'can', at: at(9, 41), body: 'Yeni'));
    await tester.settle();
    expect(tester.getBottomLeft(_line('n')).dy, closeTo(before, 1));
    expect(tester.getBottomLeft(_line('e39')).dy, lessThan(before));
  });

  testApp('older pages come by themselves, and the place stays', (
    tester,
    app,
  ) async {
    teachChat(app);
    app.server.on(
      'GET ${conversation(familyId)}/messages',
      (request) => switch (request.query['before']) {
        null => messagesJson(_evening(40, from: 80), before: 'p2'),
        'p2' => messagesJson(_evening(40, from: 40), before: 'p1'),
        _ => messagesJson(_evening(40)),
      },
    );
    await _open(tester, app, familyId);
    for (var i = 0; i < 40; i++) {
      await tester.drag(find.byType(MessageList), const Offset(0, 500));
      await tester.pump(const Duration(milliseconds: 100));
    }
    await tester.settle();
    expect(find.text('Satır 0', findRichText: true), findsOne);
    expect(
      app.server.called('GET ${conversation(familyId)}/messages'),
      hasLength(3),
      reason: 'every page once',
    );
  });

  testApp('an older page that does not come can be asked for again', (
    tester,
    app,
  ) async {
    teachChat(app);
    var isBroken = true;
    app.server.on('GET ${conversation(familyId)}/messages', (request) {
      if (request.query['before'] == null) {
        return messagesJson(_evening(30, from: 30), before: 'p1');
      }
      if (isBroken) throw const FakeError(500, 'internal');
      return messagesJson(_evening(30));
    });
    await _open(tester, app, familyId);
    for (var i = 0; i < 12; i++) {
      await tester.drag(find.byType(MessageList), const Offset(0, 500));
      await tester.pump(const Duration(milliseconds: 100));
    }
    await tester.settle();
    expect(find.text(app.l10n.chatEarlierFailed), findsOne);
    isBroken = false;
    await tester.tap(find.text(app.l10n.coreRetry));
    await tester.settle();
    expect(find.text(app.l10n.chatEarlierFailed), findsNothing);
  });

  testApp('more is new than fits: the talk opens where it begins', (
    tester,
    app,
  ) async {
    final evening = _evening(60, read: false);
    teachChat(
      app,
      messages: {
        familyId: [..._evening(10), ...evening.skip(10)],
      },
    );
    await _open(tester, app, familyId);
    expect(find.text(app.l10n.chatNew(n: 50)), findsOne);
    expect(find.text('Satır 10', findRichText: true), findsOne);
    expect(find.text('Satır 59', findRichText: true), findsNothing);
    await tester.pump(const Duration(seconds: 2));
    expect(
      app.server.called('POST ${conversation(familyId)}/read'),
      isEmpty,
      reason: 'the newest has not been on the screen',
    );
  });

  testApp('one sees who is writing, and says so sparingly oneself', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, familyId);
    void types(String who) => app.server.emit('chat.typing', {
      'conversationId': familyId,
      'memberId': who,
    });
    types('zeynep');
    await tester.settle();
    expect(find.text(app.l10n.chatTypingName(name: 'Zeynep')), findsOne);
    types('can');
    await tester.settle();
    expect(find.text(app.l10n.chatTypingMany(n: 2)), findsOne);
    await tester.pump(const Duration(seconds: 8));
    expect(find.text(app.l10n.chatTypingMany(n: 2)), findsNothing);

    for (final text in ['M', 'Me', 'Mer', 'Merh']) {
      await tester.enterText(find.byType(TextField), text);
      await tester.pump(const Duration(milliseconds: 500));
    }
    final told = app.server.sockets.last.heard.where(
      (message) => message['type'] == 'typing',
    );
    expect(told, hasLength(1));
  });

  testApp('words that were not sent are still there later', (
    tester,
    app,
  ) async {
    teachChat(app);
    await app.open(tester, path: Links.messages);
    await tester.settle();
    app.router.push(Links.chat(withAyse('can'))).ignore();
    await tester.settle();
    await tester.enterText(find.byType(TextField), 'Yarın saat');
    await tester.pump(const Duration(seconds: 1));
    app.router.pop();
    await tester.settle();
    expect(
      find.text(app.l10n.chatDraft(text: 'Yarın saat')),
      findsOne,
      reason: 'the list says so',
    );
    // As after a restart: only what is written on the phone is still there.
    app.container.invalidate(draftProvider(withAyse('can')));
    await tester.settle();
    app.router.push(Links.chat(withAyse('can'))).ignore();
    await tester.settle();
    expect(find.widgetWithText(TextField, 'Yarın saat'), findsOne);
  });

  testApp('one tap sends an answer that is ready', (tester, app) async {
    teachChat(app);
    await _open(tester, app, _zeynep);
    await tester.tap(find.text('Yoldayım'));
    await tester.settle();
    final body = app.server.called('POST $_toZeynep').single.body! as Json;
    expect((body['kind'], body['body']), ('quick', 'Yoldayım'));

    await tester.enterText(find.byType(TextField), 'A');
    await tester.settle();
    expect(find.byType(FbChip), findsNothing);
  });

  testApp('a text that is too long is cut where the server would refuse it', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, _zeynep);
    await tester.enterText(find.byType(TextField), '${'a' * 3999}\u{1F600}b');
    await tester.pump();
    final field = tester.widget<TextField>(find.byType(TextField));
    expect(field.controller!.text, 'a' * 3999, reason: 'no half emoji');
    expect(find.text(app.l10n.chatTooLong(n: 4000)), findsOne);
  });

  testApp('a message can be copied, reported and, if it is mine, deleted', (
    tester,
    app,
  ) async {
    teachChat(app);
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'Clipboard.setData') {
          copied = (call.arguments as Map)['text'] as String;
        }
        return null;
      },
    );
    await _open(tester, app, familyId);
    await tester.longPress(find.text('Tatlı benden', findRichText: true));
    await tester.settle();
    expect(find.text(app.l10n.chatReport), findsOne);
    expect(find.text(app.l10n.chatDeleteForAll), findsNothing);
    await tester.tap(find.text(app.l10n.coreCopy));
    await tester.settle();
    expect(copied, 'Tatlı benden');

    final mine = find.text(
      'Dişçiden çıkınca biz de geliriz',
      findRichText: true,
    );
    await tester.longPress(mine);
    await tester.settle();
    expect(find.text(app.l10n.chatReport), findsNothing);
    expect(
      find.text(app.l10n.chatWhoWaits(names: 'Kemal')),
      findsOne,
      reason: 'his phone is off',
    );
    await tester.tap(find.text(app.l10n.chatDeleteForAll));
    await tester.settle();
    expect(find.text(app.l10n.chatDeleteBody), findsOne);
    await tester.tap(find.text(app.l10n.chatDeleteForAll));
    await tester.settle();
    expect(mine, findsNothing);
    expect(find.text(app.l10n.chatDeletedByMe), findsOne);
    expect(app.server.called('DELETE $familyPath/messages/f6'), hasLength(1));
  });

  testApp('somebody deletes a message: it says so here, too', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, familyId);
    arrive(
      app,
      messageJson('f4', from: 'mehmet', at: at(8, 31), deletedAt: at(9, 41)),
    );
    await tester.settle();
    expect(find.text('Tatlı benden', findRichText: true), findsNothing);
    expect(find.text(app.l10n.chatDeleted), findsOne);
    await tester.longPress(
      find.text(app.l10n.chatDeleted),
      warnIfMissed: false,
    );
    await tester.settle();
    expect(find.text(app.l10n.coreCopy), findsNothing);
  });

  testApp('one that we took away after a report says so, also to its author', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, familyId);
    for (final (id, from) in [('f4', 'mehmet'), ('f5', 'ayse')]) {
      arrive(
        app,
        messageJson(
          id,
          from: from,
          at: at(8, from == 'ayse' ? 32 : 31),
          deletedAt: at(9, 41),
          isRemoved: true,
        ),
      );
    }
    await tester.settle();
    expect(find.text(app.l10n.chatRemoved), findsExactly(2));
    expect(find.text(app.l10n.chatDeleted), findsNothing);
    expect(find.text(app.l10n.chatDeletedByMe), findsNothing);
  });

  testApp('blocking says what stays, closes the field and can be undone', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, _zeynep);
    await tester.tap(find.text('Zeynep').first);
    await tester.settle();
    await tester.tap(find.text(app.l10n.chatBlock));
    await tester.settle();
    expect(find.text(app.l10n.chatBlockBody), findsOne);
    await tester.tap(find.text(app.l10n.chatBlock));
    await tester.settle();
    expect(app.server.called('PATCH ${conversation(_zeynep)}').single.body, {
      'blocked': true,
    });
  });

  testApp('what cannot be blocked right now goes back and says why', (
    tester,
    app,
  ) async {
    teachChat(app);
    await _open(tester, app, _zeynep);
    app.setOnline(false);
    await tester.pump();
    await tester.tap(find.text('Zeynep').first);
    await tester.settle();
    await tester.tap(find.text(app.l10n.chatBlock));
    await tester.settle();
    await tester.tap(find.text(app.l10n.chatBlock));
    await tester.settle();
    expect(find.byType(TextField), findsOne);
    expect(find.text(app.l10n.coreOfflineTitle), findsOne);
  });

  testApp('somebody who has left can be read but not written to', (
    tester,
    app,
  ) async {
    final id = withAyse('elif');
    teachChat(
      app,
      conversations: [
        conversationJson(
          id,
          partner: 'elif',
          writable: false,
          former: [
            {'id': 'elif', 'displayName': 'Elif', 'colorIndex': 6},
          ],
        ),
      ],
    );
    app.server.answer(
      'GET ${conversation(id)}/messages',
      messagesJson([
        messageJson('x', to: id, from: 'elif', at: at(8, 0), body: 'Hoşça kal'),
      ]),
    );
    await _open(tester, app, id);
    expect(find.text('Elif'), findsOne);
    expect(find.text('Hoşça kal', findRichText: true), findsOne);
    expect(find.text(app.l10n.chatClosed), findsOne);
    expect(find.byType(TextField), findsNothing);
    expect(find.bySemanticsLabel(app.l10n.chatCall), findsNothing);
  });

  testApp('a conversation that is not ours is gone', (tester, app) async {
    teachChat(app);
    await _open(tester, app, 'somewhere-else');
    expect(find.byType(FbGone), findsOne);
    expect(find.byType(TextField), findsNothing);
  });

  testApp('never opened and no internet: one can still write', (
    tester,
    app,
  ) async {
    teachChat(app);
    await app.open(tester, path: Links.messages);
    await tester.settle();
    app.setOnline(false);
    app.router.push(Links.chat(withAyse('mehmet'))).ignore();
    await tester.settle();
    expect(find.text(app.l10n.coreRetry), findsOne);
    await _write(tester, app, 'Eve gelince ara');
    expect(find.text('Eve gelince ara', findRichText: true), findsOne);
    expect(find.text(app.l10n.chatWaiting), findsOne);
  });

  testApp(
    'a child reads what matters where nothing is written yet',
    me: 'can',
    (tester, app) async {
      app.server
        ..answer('GET $familyPath/conversations', listToJson(const []))
        ..answer('GET $familyPath/quick-replies', {'items': <String>[]})
        ..answer(
          'GET ${conversation(familyId)}/messages',
          messagesJson(const []),
        );
      await _open(tester, app, familyId);
      expect(find.text(app.l10n.chatFirst), findsOne);
      expect(find.text(app.l10n.chatSafety), findsOne);
      arrive(
        app,
        messageJson('a', from: 'ayse', at: at(9, 41), body: 'Hoş geldin'),
      );
      await tester.settle();
      expect(find.text(app.l10n.chatSafety), findsNothing);
    },
  );

  testApp('the keyboard covers neither the field nor the newest words', (
    tester,
    app,
  ) async {
    teachChat(app, messages: {familyId: _evening(40)});
    await _open(tester, app, familyId);
    await tester.tap(find.byType(TextField));
    tester.view.viewInsets = const FakeViewPadding(bottom: 320);
    await tester.settle();
    const free = 800 - 320;
    expect(
      tester.getBottomLeft(find.byType(TextField)).dy,
      lessThanOrEqualTo(free - 8),
    );
    expect(
      tester.getBottomLeft(_line('e39')).dy,
      lessThan(tester.getTopLeft(find.byType(TextField)).dy),
    );
    // Ten lines of text do not push everything else off the screen.
    await tester.enterText(find.byType(TextField), 'a\n' * 10);
    await tester.settle();
    expect(find.byType(MessageList).hitTestable(), findsOne);
    expect(tester.getSize(find.byType(MessageList)).height, greaterThan(150));
  });

  testApp('a screen reader hears who says what, when', (tester, app) async {
    teachChat(app);
    await _open(tester, app, familyId);
    final line = tester.getSemantics(
      find.text('Tatlı benden', findRichText: true),
    );
    expect(line.label, contains('Mehmet'));
    expect(line.label, contains('Tatlı benden'));
  });
}
