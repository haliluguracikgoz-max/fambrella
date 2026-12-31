import 'dart:io';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/features/chat/data/drafts.dart';
import 'package:fambrella/features/chat/ui/message_list.dart';
import 'package:flutter/material.dart';

import '../../domain/chat/chat_samples.dart';

const _few = [Look.tr, Look.trDark, Look.ar];

/// One voice message is new, the older ones were heard.
void _prepare(TestApp app) {
  teachChat(app);
  _knows(app);
}

/// The talk of the family, all read. A voice can still be new after that.
void _prepareFamily(TestApp app) {
  _prepare(app);
  teachChat(
    app,
    messages: {
      familyId: [
        for (final message in ChatSamples(app.look.language).family)
          {
            ...message,
            'readBy': {...message['readBy'] as List, 'ayse'}.toList(),
          },
      ],
    },
  );
}

/// The phone has been in use for a while.
void _knows(TestApp app) => app.read(cacheStoreProvider).write('chat/heard', {
  'since': at(0, 0, day: 30),
  'ids': <String>[],
}, shotTime);

/// The conversation with Zeynep, with a message that waits for the internet.
Future<void> _writeOffline(WidgetTester tester, TestApp app) async {
  app.setOnline(false);
  await tester.pump();
  await tester.enterText(
    find.byType(TextField),
    ChatSamples(app.look.language).pickUp,
  );
  await tester.pump();
  await tester.tap(find.bySemanticsLabel(app.l10n.chatSend));
  await tester.settle();
}

/// The time of a picture stands still, but a recording gets longer.
Future<void> _whileTimePasses(
  WidgetTester tester,
  Future<void> Function() body,
) {
  final start = tester.binding.clock.now();
  return withClock(
    Clock(() => shotTime.add(tester.binding.clock.now().difference(start))),
    body,
  );
}

/// Holds a message of the family until its sheet is there.
Future<void> _hold(WidgetTester tester, TestApp app, int message) async {
  final body = ChatSamples(app.look.language).family[message]['body'] as String;
  final words = find.text(body, findRichText: true);
  await tester.reach(words, by: 120);
  await tester.ensureVisible(words);
  await tester.pump();
  await tester.longPress(words);
  await tester.settle();
}

void main() {
  shotGroup('chat', columns: 6);

  // The list.
  shotScreen('chat', 'list', Links.messages, prepare: _prepare);
  shotScreen(
    'chat',
    'list states',
    Links.messages,
    looks: _few,
    prepare: (app) {
      final samples = ChatSamples(app.look.language);
      _prepare(app);
      final [family, zeynep, mehmet, can, nermin] = samples.conversations;
      teachChat(
        app,
        conversations: [
          {...family, 'muted': true},
          zeynep,
          {
            ...mehmet,
            'last': messageJson(
              'm2',
              to: withAyse('mehmet'),
              from: 'mehmet',
              at: at(8, 20),
              deletedAt: at(8, 21),
            ),
          },
          {...can, 'unread': 0},
          nermin,
        ],
      );
      app.read(draftProvider(withAyse('can')).notifier).keep(samples.hungry);
    },
  );

  // The talk of the family.
  shotScreen('chat', 'family', Links.chat(familyId), prepare: _prepareFamily);
  shotScreen(
    'chat',
    'first',
    Links.chat(familyId),
    me: 'can',
    prepare: (app) {
      _prepare(app);
      app.server
        ..answer(
          'GET ${conversation(familyId)}/messages',
          messagesJson(const []),
        )
        ..answer('GET $familyPath/conversations', listToJson(const []));
    },
  );

  shotScreen(
    'chat',
    'alone',
    Links.chat(familyId),
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: (app) {
      teachChat(app, conversations: const [], messages: const {familyId: []});
      app.server.answer('GET $familyPath', familyJson(who: ['ayse']));
    },
  );

  // A private talk.
  shotScreen(
    'chat',
    'direct',
    Links.chat(withAyse('zeynep')),
    prepare: _prepare,
    act: (tester, app) async {
      await _writeOffline(tester, app);
      app.setOnline(true);
      app.server.on(
        'POST ${conversation(withAyse('zeynep'))}/messages',
        (_) => throw const LostAnswer(),
      );
      await tester.enterText(
        find.byType(TextField),
        ChatSamples(app.look.language).hungry,
      );
    },
  );
  shotScreen(
    'chat',
    'offline',
    Links.chat(withAyse('zeynep')),
    looks: _few,
    prepare: _prepare,
    act: _writeOffline,
  );

  // The voice.
  shotScreen(
    'chat',
    'record',
    Links.chat(withAyse('zeynep')),
    prepare: (app) {
      _prepare(app);
      usePhoneFolder();
    },
    act: (tester, app) => _whileTimePasses(tester, () async {
      final microphone = FakeMicrophone();
      await holdDown(
        tester,
        find.bySemanticsLabel(app.l10n.chatRecord),
        const Duration(seconds: 1),
      );
      microphone.hear([...wave, ...wave]);
      await tester.pump(const Duration(milliseconds: 5300));
    }),
  );
  shotScreen(
    'chat',
    'hands free',
    Links.chat(withAyse('zeynep')),
    looks: const [
      ...Look.all,
      Look(language: FbLanguage.es, textScale: 2),
      Look(language: FbLanguage.de, textScale: 2),
    ],
    prepare: (app) {
      _prepare(app);
      usePhoneFolder();
    },
    act: (tester, app) => _whileTimePasses(tester, () async {
      final microphone = FakeMicrophone();
      final finger = await holdDown(
        tester,
        find.bySemanticsLabel(app.l10n.chatRecord),
        const Duration(seconds: 1),
      );
      microphone.hear([...wave, ...wave]);
      await finger.moveBy(const Offset(0, -80));
      await finger.up();
      await tester.pump(const Duration(seconds: 40));
    }),
  );
  shotScreen(
    'chat',
    'recorded',
    Links.chat(withAyse('zeynep')),
    prepare: (app) {
      _prepare(app);
      usePhoneFolder();
    },
    act: (tester, app) => _whileTimePasses(tester, () async {
      final microphone = FakeMicrophone();
      final recorder = app.read(recorderProvider(withAyse('zeynep')).notifier);
      await recorder.begin();
      microphone.hear(wave);
      await tester.pump(const Duration(seconds: 23));
      microphone.interrupt();
      await tester.settle();
    }),
  );

  // Listening, one and a half times as fast.
  shotScreen(
    'chat',
    'playing',
    Links.chat(familyId),
    prepare: (app) {
      _prepareFamily(app);
      usePhoneFolder();
    },
    act: (tester, app) async {
      final speaker = FakeLoudspeaker();
      await tester.runAsync(() async {
        final path = await app.read(recordingsProvider).place('f7');
        File(path).writeAsBytesSync([1]);
      });
      await tester.tap(find.bySemanticsLabel(app.l10n.chatPlay));
      await tester.settle();
      speaker.at(const Duration(seconds: 7));
      await tester.pump();
      await tester.tap(find.text('0:07'));
    },
  );

  // A message in the hand.
  shotScreen(
    'chat',
    'message',
    Links.chat(familyId),
    prepare: _prepareFamily,
    act: (tester, app) => _hold(tester, app, 3),
  );
  shotScreen(
    'chat',
    'message mine',
    Links.chat(familyId),
    looks: _few,
    prepare: _prepareFamily,
    act: (tester, app) => _hold(tester, app, 5),
  );
  shotScreen(
    'chat',
    'report',
    Links.chat(familyId),
    prepare: _prepareFamily,
    act: (tester, app) async {
      await _hold(tester, app, 3);
      await tester.tap(find.text(app.l10n.chatReport));
      await tester.settle();
    },
  );
  shotScreen(
    'chat',
    'report danger',
    Links.chat(familyId),
    prepare: _prepareFamily,
    act: (tester, app) async {
      await _hold(tester, app, 3);
      await tester.tap(find.text(app.l10n.chatReport));
      await tester.settle();
      final danger = find.text(app.l10n.chatReasonDanger);
      await tester.reach(danger);
      await tester.tap(danger);
      await tester.settle();
    },
  );

  // What one can set.
  shotScreen(
    'chat',
    'options',
    Links.chat(withAyse('kemal')),
    prepare: _prepare,
    act: (tester, app) async {
      await tester.tap(find.text('Kemal').first);
      await tester.settle();
    },
  );
  shotScreen(
    'chat',
    'block',
    Links.chat(withAyse('kemal')),
    prepare: _prepare,
    act: (tester, app) async {
      await tester.tap(find.text('Kemal').first);
      await tester.settle();
      await tester.tap(find.text(app.l10n.chatBlock));
      await tester.settle();
    },
  );
  shotScreen(
    'chat',
    'blocked',
    Links.chat(withAyse('zeynep')),
    looks: _few,
    prepare: (app) {
      _prepare(app);
      final samples = ChatSamples(app.look.language);
      app.server.answer(
        'GET $familyPath/conversations',
        listToJson([
          conversationJson(
            withAyse('zeynep'),
            partner: 'zeynep',
            last: samples.zeynep.last,
            blocked: true,
            writable: false,
          ),
        ]),
      );
    },
  );
  shotScreen(
    'chat',
    'app off',
    Links.chat(withAyse('zeynep')),
    looks: const [...Look.all, Look.arHuge],
    prepare: (app) {
      _prepare(app);
      app.server.answer(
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
      );
    },
    act: (tester, app) async {
      await tester.enterText(
        find.byType(TextField),
        ChatSamples(app.look.language).pickUp,
      );
      await tester.pump();
      await tester.tap(find.bySemanticsLabel(app.l10n.chatSend));
      await tester.settle();
    },
  );
  shotScreen(
    'chat',
    'microphone refused',
    Links.chat(withAyse('zeynep')),
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: _prepare,
    act: (tester, app) async {
      FakeMicrophone(isAllowedAlready: false, saysYes: false);
      final finger = await holdDown(
        tester,
        find.bySemanticsLabel(app.l10n.chatRecord),
        const Duration(milliseconds: 500),
      );
      await finger.up();
      await tester.settle();
    },
  );
  shotScreen('chat', 'quick replies', '/quick-replies', prepare: _prepare);

  // Nothing there yet, and nothing at all.
  shotScreen(
    'chat',
    'error',
    Links.chat(withAyse('mehmet')),
    looks: _few,
    prepare: (app) {
      _prepare(app);
      app.setOnline(false);
    },
  );

  // What people really write.
  shotScreen(
    'chat',
    'words',
    Links.chat(familyId),
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: (app) {
      teachChat(app, messages: {familyId: _hardWords});
      _knows(app);
    },
  );
  shotScreen(
    'chat',
    'refused',
    Links.chat(withAyse('zeynep')),
    looks: _few,
    prepare: (app) {
      _prepare(app);
      app.server.on(
        'POST ${conversation(withAyse('zeynep'))}/messages',
        (_) => throw FakeError(
          403,
          'forbidden',
          message: ChatSamples(app.look.language).closed,
        ),
      );
    },
    act: (tester, app) async {
      await tester.enterText(
        find.byType(TextField),
        ChatSamples(app.look.language).pickUp,
      );
      await tester.pump();
      await tester.tap(find.bySemanticsLabel(app.l10n.chatSend));
    },
  );
  shotScreen(
    'chat',
    'limited',
    Links.chat(familyId),
    prepare: (app) {
      _prepareFamily(app);
      final samples = ChatSamples(app.look.language);
      app.server.answer(
        'GET $familyPath/conversations',
        listToJson([
          conversationJson(
            familyId,
            last: samples.family.last,
            notice: samples.limited,
          ),
        ]),
      );
    },
  );
  shotScreen(
    'chat',
    'new',
    Links.chat(familyId),
    looks: _few,
    prepare: (app) {
      _prepare(app);
      final samples = ChatSamples(app.look.language).family;
      teachChat(
        app,
        messages: {
          familyId: [
            for (final (i, message) in samples.indexed)
              if (i != 5)
                {...message, 'readBy': i < 3 ? everybody : const <String>[]},
          ],
        },
      );
    },
    act: (tester, app) async => app.server.emit('chat.typing', {
      'conversationId': familyId,
      'memberId': 'zeynep',
    }),
  );

  // Somebody reads what was written yesterday, and the others go on.
  shotScreen(
    'chat',
    'further up',
    Links.chat(familyId),
    looks: _few,
    prepare: (app) {
      _prepare(app);
      final samples = ChatSamples(app.look.language).family;
      teachChat(
        app,
        messages: {
          familyId: [
            for (final day in [2, 1])
              for (final (i, message) in samples.take(6).indexed)
                {
                  ...message,
                  'id': 'day$day$i',
                  'at': at(17, i * 7, day: day),
                  'readBy': everybody,
                },
          ],
        },
      );
    },
    act: (tester, app) async {
      await tester.drag(find.byType(MessageList), const Offset(0, 380));
      final [_, _, _, first, second, ...] = ChatSamples(
        app.look.language,
      ).family;
      arrive(app, {...first, 'at': at(9, 40), 'readBy': const <String>[]});
      arrive(app, {...second, 'at': at(9, 41), 'readBy': const <String>[]});
    },
  );

  // Large families and long names.
  for (final (name, path) in [
    ('list long', Links.messages),
    ('family long', Links.chat(familyId)),
    ('direct long', Links.chat(withAyse('nermin'))),
  ]) {
    shotScreen(
      'chat',
      name,
      path,
      looks: const [Look.tr, Look.trLarge],
      prepare: (app) {
        _prepare(app);
        app.server.answer(
          'GET $familyPath',
          familyJson(
            change: {
              'mehmet': {'displayName': 'Maximilian-Alexander'},
              'nermin': {'displayName': 'Büyükanneannem Nermin'},
            },
          ),
        );
      },
    );
  }
  shotScreen(
    'chat',
    'family many',
    Links.chat(familyId),
    looks: const [Look.tr, Look.trLarge],
    prepare: (app) {
      _prepare(app);
      final family = familyJson();
      family['members'] = [
        ...family['members'] as List,
        for (final (i, name) in [
          'Elif',
          'Deniz',
          'Emre',
          'Selin',
          'Burak',
          'Ece',
        ].indexed)
          {
            ...memberJson('can'),
            'id': 'more$i',
            'userId': 'user-more$i',
            'displayName': name,
            'colorIndex': (i + 6) % 8,
          },
      ];
      app.server.answer('GET $familyPath', family);
    },
  );
}

/// Links, numbers, a word that is wider than a bubble, the other writing direction, and
/// what is left of messages that are gone.
final _hardWords = [
  messageJson(
    'w1',
    from: 'mehmet',
    at: at(8, 2),
    body:
        'Biletler burada: https://www.example.com/bilet/istanbul-ankara, '
        'görevli 0555 000 00 07',
    read: everybody,
  ),
  messageJson(
    'w2',
    from: 'zeynep',
    at: at(8, 14),
    body:
        'Muvaffakiyetsizleştiricileştiriveremeyebileceklerimizdenmişsinizcesine',
    read: everybody,
  ),
  messageJson(
    'w3',
    from: 'can',
    at: at(8, 20),
    body: 'مرحبا آنا، سأتأخر 10 دقائق. رقم السائق 0555 000 00 07',
    read: everybody,
  ),
  messageJson('w4', from: 'can', at: at(8, 21), deletedAt: at(8, 22)),
  messageJson(
    'w5',
    from: 'ayse',
    at: at(8, 30),
    body: 'Sorun değil Can.\n\nKapının önünde bekle, “geldim” yaz.',
    read: everybody,
  ),
  messageJson(
    'w6',
    from: 'kemal',
    at: at(8, 40),
    voiceSeconds: 18,
    hasSound: false,
  ),
];
