import 'dart:async';
import 'dart:io';

import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/features/simple/data/big_sounds.dart';
import 'package:fambrella/features/simple/ui/big_message.dart';
import 'package:fambrella/features/simple/ui/big_notice.dart';
import 'package:flutter/material.dart';

import '../meds/meds_samples.dart' show MedsServer, medJson;
import 'big_chat_samples.dart';

final _ayse = withNermin('ayse');
final _mehmet = withNermin('mehmet');

/// Twelve lines of yesterday, all read.
List<Json> _yesterday([int count = 12]) => [
  for (var i = 0; i < count; i++)
    fromAyse('y$i', 'Satır $i', at: at(18, i, day: 1)),
];

Future<void> _open(WidgetTester tester, TestApp app, String path) async {
  await app.open(tester, path: path);
  await tester.settle();
}

Future<void> _tap(WidgetTester tester, String words) async {
  await tester.tap(find.text(words));
  await tester.settle();
}

/// The file comes from the real file system of this computer, step by step.
Future<void> _upload(WidgetTester tester) async {
  for (var i = 0; i < 12; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 20)),
    );
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The colour that [words] stand on.
Color? _behind(WidgetTester tester, String words) => tester
    .widgetList<DecoratedBox>(
      find.ancestor(of: find.text(words), matching: find.byType(DecoratedBox)),
    )
    .map((box) => (box.decoration as BoxDecoration).color)
    .firstWhere((color) => color != null, orElse: () => null);

void main() {
  group('the tile', () {
    testApp('says how many wait and opens where they are', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = NerminsChat(
        app,
        family: [
          messageJson('f1', from: 'can', at: at(9, 30), read: everybody),
        ],
        ayse: [
          fromAyse(
            'a1',
            'Anneciğim, akşama geliyoruz',
            at: at(8, 10),
            isRead: false,
          ),
          fromAyse('a2', 'Bir şey lazım mı?', at: at(8, 11), isRead: false),
        ],
      );
      await _open(tester, app, Links.simple);
      expect(find.text('2 yeni'), findsOne);
      await _tap(tester, 'Mesajlar');
      expect(app.path, bigChat(_ayse), reason: 'not where the newest one is');
      expect(find.text('Ayşe'), findsWidgets);
      expect(find.text('2 yeni mesaj'), findsOne);
      expect(find.text('Anneciğim, akşama geliyoruz'), findsOne);
      expect(find.text('Bir şey lazım mı?'), findsOne);

      // Seen, so nothing waits any more, here and on her other devices.
      await tester.pump(const Duration(seconds: 1));
      await tester.settle();
      final read = app.server.called('POST ${conversation(_ayse)}/read');
      expect((read.single.body! as Json)['messageId'], 'a2');
      await _tap(tester, 'Geri');
      expect(app.path, Links.simple);
      expect(find.text('2 yeni'), findsNothing);
      expect(chat.sentTo(_ayse), isEmpty);
    });

    testApp('waits with its light for a dose that is due', me: 'nermin', (
      tester,
      app,
    ) async {
      NerminsChat(
        app,
        ayse: [fromAyse('a1', 'Uyandın mı?', at: at(9, 0), isRead: false)],
      );
      MedsServer(app, [
        medJson('drops', of: 'nermin', name: 'Göz damlası', times: ['09:30']),
      ]);
      await _open(tester, app, Links.simple);
      final sun = tester.element(find.text('İyiyim')).colors.sun;
      expect(_behind(tester, '09:30'), sun);
      expect(_behind(tester, '1 yeni'), isNot(sun));
    });

    testApp('without a message leads to the family', me: 'nermin', (
      tester,
      app,
    ) async {
      NerminsChat(app);
      await _open(tester, app, Links.simple);
      await _tap(tester, 'Mesajlar');
      expect(app.path, bigChat(familyId));
      expect(find.text('Henüz mesaj yok'), findsOne);
      expect(find.text('Konuş'), findsOne);
    });

    testApp('muted conversations wait quietly', me: 'nermin', (
      tester,
      app,
    ) async {
      NerminsChat(
        app,
        ayse: [fromAyse('a1', 'Uyandın mı?', at: at(8, 0))],
        family: [messageJson('f1', from: 'can', at: at(7, 0), body: 'Hey')],
        change: {
          familyId: {'muted': true},
        },
      );
      await _open(tester, app, '/simple/chat');
      expect(app.path, bigChat(_ayse));
      expect(find.text('Yeni mesaj: Yılmaz Ailesi'), findsNothing);
    });
  });

  group('a conversation', () {
    testApp('shows what was said last, and more on demand', me: 'nermin', (
      tester,
      app,
    ) async {
      NerminsChat(app, ayse: _yesterday());
      await _open(tester, app, bigChat(_ayse));
      expect(find.byType(BigMessage), findsNWidgets(3));
      expect(find.text('Dün'), findsOne);
      expect(find.text('Satır 11'), findsOne);
      expect(find.text('Satır 8'), findsNothing);

      await tester.ensureVisible(find.text('Daha eski mesajlar'));
      await tester.pump();
      await _tap(tester, 'Daha eski mesajlar');
      expect(find.byType(BigMessage), findsNWidgets(8));
      // What has just come is on the screen, not somewhere above it.
      expect(find.text('Satır 8').hitTestable(), findsOne);

      await tester.ensureVisible(find.text('Daha eski mesajlar'));
      await tester.pump();
      await _tap(tester, 'Daha eski mesajlar');
      expect(find.byType(BigMessage), findsNWidgets(12));
      expect(find.text('Daha eski mesajlar'), findsNothing);
    });

    testApp('asks the server for what is older still', me: 'nermin', (
      tester,
      app,
    ) async {
      NerminsChat(app);
      final path = 'GET ${conversation(_ayse)}/messages';
      app.server.on(
        path,
        (request) => request.query['before'] == null
            ? messagesJson(_yesterday(4), before: 'older')
            : messagesJson([
                fromAyse('o1', 'Geçen hafta', at: at(12, 0, day: 6)),
              ]),
      );
      await _open(tester, app, bigChat(_ayse));
      await tester.ensureVisible(find.text('Daha eski mesajlar'));
      await tester.pump();
      await _tap(tester, 'Daha eski mesajlar');
      expect(find.text('Geçen hafta'), findsOne);
      expect(find.text('Daha eski mesajlar'), findsNothing);
    });

    testApp('begins with the first new one, however many there are', (
      tester,
      app,
    ) async {
      NerminsChat(
        app,
        ayse: [
          ..._yesterday(2),
          for (var i = 0; i < 9; i++)
            fromAyse('n$i', 'Yeni satır $i', at: at(8, i), isRead: false),
        ],
      );
      await _open(tester, app, bigChat(_ayse));
      expect(find.text('9 yeni mesaj').hitTestable(), findsOne);
      expect(find.text('Yeni satır 0').hitTestable(), findsOne);
      // Only what has been on the screen counts as read.
      await tester.pump(const Duration(seconds: 1));
      expect(app.server.called('POST ${conversation(_ayse)}/read'), isEmpty);

      while (find.text('Devamı').evaluate().isNotEmpty) {
        await _tap(tester, 'Devamı');
        await tester.settle();
      }
      expect(find.text('Yeni satır 8').hitTestable(), findsOne);
      await tester.pump(const Duration(seconds: 1));
      await tester.settle();
      expect(
        app.server.called('POST ${conversation(_ayse)}/read'),
        hasLength(1),
      );
    }, me: 'nermin');

    testApp('what she has answered elsewhere waits no more', me: 'nermin', (
      tester,
      app,
    ) async {
      // The server has not heard that she has read it, only that she has written.
      NerminsChat(
        app,
        ayse: [
          fromAyse('a1', 'Uyandın mı?', at: at(8, 0), isRead: false),
          toAyse('n1', 'Uyandım', at: at(8, 5)),
        ],
      );
      await _open(tester, app, bigChat(_ayse));
      await tester.pump(const Duration(seconds: 1));
      await tester.settle();
      final read = app.server.called('POST ${conversation(_ayse)}/read');
      expect(read.single.body, {'messageId': 'a1'});
      expect(app.read(unreadProvider), 0);
    });

    testApp('a new one appears by itself', me: 'nermin', (tester, app) async {
      NerminsChat(app, ayse: _yesterday(3));
      await _open(tester, app, bigChat(_ayse));
      arrive(app, fromAyse('a9', 'Kapıdayız', at: at(9, 41), isRead: false));
      await tester.settle();
      await tester.settle();
      expect(find.text('Kapıdayız').hitTestable(), findsOne);
    });

    testApp('says when the app of the other one is off', me: 'nermin', (
      tester,
      app,
    ) async {
      NerminsChat(
        app,
        ayse: _yesterday(3),
        members: {
          'mehmet': {'presence': presenceJson('paused', off: true)},
        },
      );
      const off = 'Fambrella telefonunda kapalı';
      await _open(tester, app, bigChat(_ayse));
      expect(find.text(off), findsNothing);
      await _tap(tester, 'Kişi seç');
      expect(find.text(off), findsOne);
      await _tap(tester, 'Mehmet');
      expect(find.text(off).hitTestable(), findsOne);
      expect(find.text('Konuş'), findsOne, reason: 'it waits for him');
    });

    testApp('the face of somebody whose app is off is pale', me: 'nermin', (
      tester,
      app,
    ) async {
      NerminsChat(
        app,
        ayse: _yesterday(3),
        members: {
          'mehmet': {'presence': presenceJson('paused', off: true)},
          'kemal': {'presence': presenceJson('paused')},
        },
      );
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Kişi seç');
      final states = {
        for (final face in tester.widgetList<FbAvatar>(find.byType(FbAvatar)))
          face.name: face.state,
      };
      expect(states['Mehmet'], FbPersonState.paused);
      expect(states['Kemal'], FbPersonState.ok, reason: 'he reads messages');
      expect(states['Ayşe'], FbPersonState.ok);
    });

    testApp('news from elsewhere stand above it and lead there', (
      tester,
      app,
    ) async {
      NerminsChat(
        app,
        ayse: _yesterday(3),
        mehmet: [
          messageJson(
            'm1',
            to: _mehmet,
            from: 'mehmet',
            at: at(9, 0),
            body: 'Anne, kapıyı açar mısın?',
          ),
        ],
      );
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Yeni mesaj: Mehmet');
      expect(app.path, bigChat(_mehmet));
      expect(find.text('Anne, kapıyı açar mısın?'), findsOne);
      await _tap(tester, 'Geri');
      expect(app.path, Links.simple, reason: 'back is always the large tiles');
    }, me: 'nermin');

    for (final language in FbLanguage.values) {
      testApp(
        'news from elsewhere leave room while it loads, ${language.code} x2.0',
        me: 'nermin',
        look: Look(language: language, textScale: 2),
        (tester, app) async {
          NerminsChat(
            app,
            mehmet: [
              messageJson('m1', to: _mehmet, from: 'mehmet', at: at(9, 0)),
            ],
          );
          // The bars of the phone take their part too.
          tester.view.padding = const FakeViewPadding(top: 30, bottom: 24);
          final late = Completer<Object?>();
          app.server.on(
            'GET ${conversation(familyId)}/messages',
            (_) => late.future,
          );
          await app.open(tester, path: bigChat(familyId));
          await tester.settle();
          expect(find.byType(BigNewsBanner), findsOne);
          expect(find.byType(FbSkeletonRows), findsOne);
          // Too little room would have failed the test by now.
          late.complete(pageJson(const []));
          await tester.settle();
          expect(find.byType(FbSkeletonRows), findsNothing);
        },
      );
    }

    testApp('another person is two taps away', me: 'nermin', (
      tester,
      app,
    ) async {
      NerminsChat(app, ayse: _yesterday(3));
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Kişi seç');
      expect(find.text('Kiminle konuşalım?'), findsOne);
      await _tap(tester, 'Mehmet');
      expect(app.path, bigChat(_mehmet));
      expect(find.text('Henüz mesaj yok'), findsOne);
    });

    testApp('nobody can be answered whom the server keeps apart', (
      tester,
      app,
    ) async {
      NerminsChat(
        app,
        ayse: _yesterday(1),
        change: {
          _ayse: {'writable': false},
        },
      );
      await _open(tester, app, bigChat(_ayse));
      expect(find.text('Satır 0'), findsOne);
      expect(find.text(app.l10n.chatClosed), findsOne);
      expect(find.text('Konuş'), findsNothing);
      expect(find.text('Yanıt seç'), findsNothing);
    }, me: 'nermin');

    testApp('one that is not mine is gone', me: 'nermin', (tester, app) async {
      NerminsChat(app);
      await _open(tester, app, bigChat('somebody-elses'));
      expect(find.byType(FbGone), findsOne);
      expect(find.text('Konuş'), findsNothing);
    });

    testApp('without internet and without a memory it says so', me: 'nermin', (
      tester,
      app,
    ) async {
      NerminsChat(app);
      app.server.on(
        'GET ${conversation(_ayse)}/messages',
        (_) => throw const FakeError(500, 'internal'),
      );
      await _open(tester, app, bigChat(_ayse));
      expect(find.byType(FbErrorState), findsOne);
      expect(find.text('Konuş'), findsOne, reason: 'It waits on the phone');
    });
  });

  group('an answer', () {
    testApp('is one tap, and the page says that it is there', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = NerminsChat(app, ayse: _yesterday(3));
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Yanıt seç');
      await _tap(tester, 'Tamam');
      final sent = chat.sentTo(_ayse).single;
      expect(sent['body'], 'Tamam');
      expect(sent['kind'], 'quick');
      expect(find.text('Gönderildi'), findsOne);
      expect(find.byType(BigTick), findsOne);
      expect(chat.phone.sounds, [BigSound.done]);

      // The answer says the same word as the button below it.
      await tester.tap(find.widgetWithText(FbButton, 'Tamam'));
      await tester.settle();
      expect(find.byType(BigMessage), findsNWidgets(4));
      expect(find.text('Tamam').hitTestable(), findsOne);
    });

    testApp('in her own words', me: 'nermin', (tester, app) async {
      final chat = NerminsChat(app, ayse: _yesterday(3));
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Yanıt seç');
      await tester.ensureVisible(find.text('Kendim yazayım'));
      await tester.pump();
      await _tap(tester, 'Kendim yazayım');
      await tester.enterText(find.byType(TextField), '  Börek yaptım  ');
      await tester.pump();
      await _tap(tester, 'Gönder');
      final sent = chat.sentTo(_ayse).single;
      expect(sent['body'], 'Börek yaptım');
      expect(sent['kind'], 'text');
      expect(find.text('Gönderildi'), findsOne);
    });

    testApp('to somebody whose app is off says when they see it', (
      tester,
      app,
    ) async {
      final chat = NerminsChat(
        app,
        ayse: _yesterday(3),
        members: {
          'ayse': {'presence': presenceJson('paused', off: true)},
        },
      );
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Yanıt seç');
      await _tap(tester, 'Yoldayım');
      expect(chat.sentTo(_ayse), hasLength(1));
      expect(find.text('Gönderildi'), findsNothing);
      expect(find.text('Mesajın bekliyor'), findsOne);
      expect(
        find.textContaining('ancak Fambrella’yı yeniden açınca görür'),
        findsOne,
      );
      expect(find.byType(BigTick), findsNothing, reason: 'nobody sees it');
      expect(chat.phone.sounds, [BigSound.noted]);
      expect(find.text('Yanlış bastım').hitTestable(), findsOne);
    }, me: 'nermin');

    testApp('to the family, while everybody has the app off', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = NerminsChat(app, members: allOff);
      await _open(tester, app, bigChat(familyId));
      await _tap(tester, 'Yanıt seç');
      await _tap(tester, 'Yoldayım');
      expect(chat.sentTo(familyId), hasLength(1));
      expect(
        find.text('Ailen bunu ancak Fambrella’yı yeniden açınca görür.'),
        findsOne,
      );
      expect(find.byType(BigTick), findsNothing);
    });

    testApp('to the family, one with the app on is enough', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = NerminsChat(app, members: {...allOff}..remove('ayse'));
      await _open(tester, app, bigChat(familyId));
      await _tap(tester, 'Yanıt seç');
      await _tap(tester, 'Yoldayım');
      expect(find.text('Gönderildi'), findsOne);
      expect(find.byType(BigTick), findsOne);
      expect(chat.phone.sounds, [BigSound.done]);
    });

    testApp('by mistake is taken back for everybody', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = NerminsChat(
        app,
        ayse: [
          ..._yesterday(2),
          toAyse('old', 'İyiyim', at: at(8, 0)),
        ],
      );
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Yanıt seç');
      await _tap(tester, 'Yoldayım');
      final id = chat.sentTo(_ayse).single['id'];
      app.server.answer('DELETE $familyPath/messages/$id', null);
      await _tap(tester, 'Yanlış bastım');
      expect(
        app.server.called('DELETE $familyPath/messages/$id'),
        hasLength(1),
      );
      expect(app.server.called('DELETE $familyPath/messages/old'), isEmpty);
      expect(find.text('Yoldayım'), findsNothing);
      expect(find.text(app.l10n.chatDeletedByMe), findsOne);
    });

    testApp('without internet waits, and can still be stopped', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = NerminsChat(app, ayse: _yesterday(3));
      await _open(tester, app, bigChat(_ayse));
      app.setOnline(false);
      await tester.pump();
      await _tap(tester, 'Yanıt seç');
      await _tap(tester, 'Yoldayım');
      expect(find.text('Gönderildi'), findsNothing);
      expect(find.text('İnternet gelince gider'), findsOne);
      expect(find.byType(BigTick), findsNothing, reason: 'nobody has it yet');
      expect(chat.phone.sounds, [BigSound.noted]);
      await _tap(tester, 'Yanlış bastım');
      expect(find.text('Yoldayım'), findsNothing);

      app.setOnline(true);
      await tester.pump(const Duration(seconds: 5));
      await tester.settle();
      expect(chat.sentTo(_ayse), isEmpty);
    });

    testApp('that waited goes by itself, and the page says so', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = NerminsChat(app, ayse: _yesterday(3));
      await _open(tester, app, bigChat(_ayse));
      app.setOnline(false);
      await tester.pump();
      await _tap(tester, 'Yanıt seç');
      await _tap(tester, 'Yoldayım');
      app.setOnline(true);
      await tester.pump(const Duration(seconds: 5));
      await tester.settle();
      expect(chat.sentTo(_ayse), hasLength(1));
      expect(find.text('Gönderildi'), findsOne);
      expect(chat.phone.sounds, [BigSound.noted, BigSound.done]);
    });

    testApp('refused: it says why, and one tap tries again', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = NerminsChat(app, ayse: _yesterday(3));
      final path = 'POST ${conversation(_ayse)}/messages';
      app.server.on(
        path,
        (_) => throw const FakeError(
          409,
          'conflict',
          message: 'Bu mesaj alınamadı.',
        ),
      );
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Yanıt seç');
      await _tap(tester, 'Yoldayım');
      expect(find.text(app.l10n.chatFailed), findsOne);
      expect(find.text('Bu mesaj alınamadı.'), findsOne);
      expect(find.widgetWithIcon(BigNoted, FbIcons.x), findsOne);
      expect(chat.phone.sounds, isEmpty);
      await _tap(tester, 'Tekrar dene');
      expect(app.server.called(path), hasLength(2));
      await _tap(tester, 'Sil');
      expect(find.text('Yoldayım'), findsNothing);
    });

    testApp('where nobody can write any more there is one way out', (
      tester,
      app,
    ) async {
      NerminsChat(app, ayse: _yesterday(3));
      final path = 'POST ${conversation(_ayse)}/messages';
      app.server.on(
        path,
        (_) => throw const FakeError(
          403,
          'forbidden',
          message: 'Bu konuşmaya artık yazılamıyor.',
        ),
      );
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Yanıt seç');
      await _tap(tester, 'Yoldayım');
      expect(find.text(app.l10n.chatFailed), findsOne);
      expect(find.text('Bu konuşmaya artık yazılamıyor.'), findsOne);
      expect(find.byType(FbButton), findsOne, reason: 'no way in a circle');
      await _tap(tester, 'Tamam');
      expect(app.server.called(path), hasLength(1));
      expect(find.text(app.l10n.chatFailed), findsNothing);
      expect(find.text('Yoldayım'), findsNothing);
    }, me: 'nermin');

    testApp('a trembling second tap sends nothing twice', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = NerminsChat(app, ayse: _yesterday(3));
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Yanıt seç');
      final place = tester.getCenter(find.text('Yoldayım'));
      await tester.tapAt(place);
      await tester.pump(const Duration(milliseconds: 120));
      await tester.tapAt(place);
      await tester.settle();
      expect(chat.sentTo(_ayse), hasLength(1));
      expect(find.text('Gönderildi'), findsOne);
    });

    testApp('the page of an answer does not stay for ever', me: 'nermin', (
      tester,
      app,
    ) async {
      NerminsChat(app, ayse: _yesterday(3));
      await _open(tester, app, bigChat(_ayse));
      await _tap(tester, 'Yanıt seç');
      await _tap(tester, 'Yoldayım');
      await tester.pump(const Duration(minutes: 1));
      await tester.settle();
      expect(find.text('Gönderildi'), findsOne, reason: 'below the message');
      expect(find.text('Yanlış bastım'), findsNothing);
      expect(find.text('Konuş'), findsOne);
    });
  });

  group('a voice', () {
    late FakeMicrophone mic;

    Future<NerminsChat> open(
      WidgetTester tester,
      TestApp app, {
      FakeMicrophone Function() microphone = FakeMicrophone.new,
    }) async {
      usePhoneFolder();
      mic = microphone();
      final chat = NerminsChat(app, ayse: _yesterday(3));
      await _open(tester, app, bigChat(_ayse));
      return chat;
    }

    testApp('one tap, speak, one tap', me: 'nermin', (tester, app) async {
      final chat = await open(tester, app);
      await tester.tap(find.text('Konuş'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Seni dinliyorum'), findsOne);
      mic.hear(wave);
      await tester.pump(const Duration(seconds: 4));
      await tester.tap(find.text('Gönder'));
      await _upload(tester);
      final sent = chat.sentTo(_ayse).single;
      expect(sent['kind'], 'voice');
      expect(sent.object('voice', (voice) => voice)['mediaId'], 'new');
      expect(find.text('Gönderildi'), findsOne);
      expect(chat.phone.sounds, [BigSound.done]);
      await _tap(tester, 'Tamam');
      expect(find.text('Dinle'), findsOne);
    });

    testApp('given up: nothing is sent, and nothing is asked', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = await open(tester, app);
      await _tap(tester, 'Konuş');
      await _tap(tester, 'Vazgeç');
      expect(find.text('Konuş'), findsOne);
      expect(app.server.called('POST $familyPath/media'), isEmpty);
      expect(chat.sentTo(_ayse), isEmpty);
    });

    testApp('goes on by itself after the question of the phone', me: 'nermin', (
      tester,
      app,
    ) async {
      await open(
        tester,
        app,
        microphone: () => FakeMicrophone(isAllowedAlready: false),
      );
      await _tap(tester, 'Konuş');
      expect(find.text('Seni dinliyorum'), findsOne);
      await _tap(tester, 'Vazgeç');
    });

    testApp(
      'forbidden: it opens the setting, and writing always works',
      me: 'nermin',
      (tester, app) async {
        await open(
          tester,
          app,
          microphone: () =>
              FakeMicrophone(isAllowedAlready: false, saysYes: false),
        );
        await _tap(tester, 'Konuş');
        expect(find.text(app.l10n.chatNotAllowedTitle), findsOne);
        await _tap(tester, 'Ayarı aç');
        expect(app.phone.core.calls, contains('openAppSettings'));
        expect(find.text('Konuş'), findsOne, reason: 'and now it may work');

        // The other way to say it is one tap away too.
        await _tap(tester, 'Konuş');
        await _tap(tester, 'Yanıt seç');
        expect(find.text('Yoldayım'), findsOne);
        await _tap(tester, 'Geri');
        expect(find.text('Konuş'), findsOne);
      },
    );

    testApp('something comes on top: what was said is kept', me: 'nermin', (
      tester,
      app,
    ) async {
      final chat = await open(tester, app);
      await tester.tap(find.text('Konuş'));
      await tester.pump(const Duration(milliseconds: 100));
      mic.hear(wave);
      await tester.pump(const Duration(seconds: 3));
      final navigator = tester.state<NavigatorState>(
        find.byType(Navigator).first,
      );
      unawaited(
        navigator.push(
          MaterialPageRoute<void>(builder: (_) => const Text('Nasılsın?')),
        ),
      );
      await tester.settle();
      expect(mic.calls, contains('stop'));
      navigator.pop();
      await tester.settle();
      expect(find.text('Bunu gönderelim mi?'), findsOne);
      expect(chat.sentTo(_ayse), isEmpty, reason: 'Nobody said so');
      await tester.tap(find.text('Gönder'));
      await _upload(tester);
      expect(chat.sentTo(_ayse), hasLength(1));
    });

    testApp('of somebody is heard with one tap', me: 'nermin', (
      tester,
      app,
    ) async {
      usePhoneFolder();
      final speaker = FakeLoudspeaker();
      await tester.runAsync(() async {
        final path = await app.read(recordingsProvider).place('v1');
        File(path).writeAsBytesSync([1]);
      });
      NerminsChat(
        app,
        ayse: [
          messageJson(
            'v1',
            to: _ayse,
            from: 'ayse',
            at: at(9, 0),
            voiceSeconds: 12,
          ),
        ],
      );
      await _open(tester, app, bigChat(_ayse));
      expect(find.text('0:12'), findsOne);
      await _tap(tester, 'Dinle');
      expect(speaker.calls, contains('play'));
      await _tap(tester, app.l10n.chatPause);
      expect(speaker.calls, contains('pause'));
    });

    testApp('is lit until it is heard, and only one thing is', me: 'nermin', (
      tester,
      app,
    ) async {
      Json voice(String id, String clock, {required bool isRead}) =>
          messageJson(
            id,
            to: _ayse,
            from: 'ayse',
            at: clock,
            voiceSeconds: id.length,
            read: isRead ? ['nermin'] : [],
          );
      NerminsChat(
        app,
        ayse: [
          voice('heard', at(8, 0), isRead: true),
          voice('new', at(9, 0), isRead: false),
          voice('last', at(9, 1), isRead: false),
        ],
        mehmet: [
          messageJson(
            'm1',
            to: _mehmet,
            from: 'mehmet',
            at: at(9, 2),
            body: 'Anne?',
          ),
        ],
      );
      await app.read(cacheStoreProvider).write('chat/heard', {
        'since': timeToJson(shotTime.subtract(const Duration(days: 9))),
        'ids': ['heard'],
      }, shotTime);
      await _open(tester, app, bigChat(_ayse));
      final sun = tester.element(find.text('Konuş')).colors.sun;
      const news = 'Yeni mesaj: Mehmet';
      List<String> lit() => [
        for (final words in ['0:05', '0:03', '0:04', news])
          if (tester
                  .widget<FbTap>(
                    find
                        .ancestor(
                          of: find.text(words),
                          matching: find.byType(FbTap),
                        )
                        .first,
                  )
                  .color ==
              sun)
            words,
      ];
      expect(lit(), ['0:03'], reason: 'the first one nobody has heard');
      await app.read(heardProvider.notifier).add('new');
      await tester.pump();
      expect(lit(), ['0:04']);
      await app.read(heardProvider.notifier).add('last');
      await tester.pump();
      expect(lit(), [news]);
    });

    testApp('that cannot be heard says why', me: 'nermin', (tester, app) async {
      usePhoneFolder();
      FakeLoudspeaker();
      NerminsChat(
        app,
        ayse: [
          messageJson(
            'v1',
            to: _ayse,
            from: 'ayse',
            at: at(9, 0),
            voiceSeconds: 12,
          ),
        ],
      );
      await _open(tester, app, bigChat(_ayse));
      app.setOnline(false);
      await tester.pump();
      await tester.tap(find.text('Dinle'));
      await _upload(tester);
      expect(find.text(app.l10n.simpleChatNotHeard), findsOne);
      expect(find.text(app.l10n.chatVoiceOffline), findsOne);
      await _tap(tester, 'Tamam');
      expect(find.text('Dinle'), findsOne);
    });
  });
}
