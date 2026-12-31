import 'dart:async';
import 'dart:ui' show Size;

import 'package:clock/clock.dart';
import 'package:fambrella/features/simple/ui/big_leave.dart';
import 'package:fambrella/features/simple/ui/big_tile.dart';
import 'package:flutter/material.dart'
    show MaterialPageRoute, Navigator, NavigatorState, TextField;

import '../health/health_samples.dart';
import '../meds/meds_samples.dart';
import 'big_chat_samples.dart';

/// Whoever needs the large buttons often has the largest letters too.
const _huge = [
  Look.trHuge,
  Look(language: FbLanguage.de, textScale: 2),
  Look.arHuge,
];

void main() {
  void shot(
    String name, {
    List<Look> looks = const [Look.tr],
    List<Look> huge = _huge,
    String path = Links.simple,
    void Function(TestApp app) prepare = bigButtons,
    Future<void> Function(WidgetTester tester, TestApp app)? act,
  }) => shotScreen(
    'simple',
    name,
    path,
    me: 'nermin',
    looks: {...looks, ...huge}.toList(),
    prepare: prepare,
    act: act,
  );

  shotGroup('simple');
  shot(
    'home',
    looks: const [
      Look.tr,
      Look.trDark,
      Look.en,
      Look.de,
      Look.ar,
      Look.trLarge,
      Look.trHuge,
      Look.arHuge,
    ],
  );
  shot(
    'home on a small phone',
    looks: [
      Look.trHuge.copyWith(size: const Size(360, 640)),
      Look.de.copyWith(size: const Size(360, 640)),
    ],
  );

  /// By tapping, as somebody goes who does not know that one can swipe.
  Future<void> goOn(WidgetTester tester, TestApp app, int steps) async {
    for (var i = 0; i < steps; i++) {
      await tester.tap(find.text(app.l10n.simpleMore));
      await tester.settle();
    }
  }

  shot(
    'home gone on',
    looks: [
      Look.trHuge.copyWith(size: const Size(360, 640)),
      Look.arHuge.copyWith(size: const Size(360, 640)),
    ],
    // All of them fit on a larger phone.
    huge: const [],
    act: (tester, app) => goOn(tester, app, 1),
  );
  shot(
    'told',
    looks: const [Look.tr, Look.trDark, Look.trHuge],
    act: (tester, app) async {
      await tester.tap(find.text(app.l10n.simpleOk));
      await tester.settle();
    },
  );
  shot(
    'told for later',
    looks: const [Look.tr, Look.trDark, Look.en],
    prepare: (app) => bigButtons(app, change: allOff),
    act: (tester, app) async {
      await tester.tap(find.text(app.l10n.simpleOk));
      await tester.settle();
    },
  );
  shot(
    'waiting for the internet',
    looks: const [Look.tr, Look.trHuge],
    act: (tester, app) async {
      app.setOnline(false);
      await tester.tap(find.text(app.l10n.simpleOk));
      await tester.settle();
    },
  );
  void teachQuestion(TestApp app) {
    bigButtons(app);
    app.server.checkins([
      checkinJson(from: ['ayse', 'zeynep'], to: 'nermin'),
    ]);
  }

  shot(
    'asked',
    looks: const [Look.tr, Look.ar],
    prepare: teachQuestion,
    act: (tester, app) async {
      await tester.settle();
      app.router.go(Links.simple);
      await tester.settle();
    },
  );
  // It comes up by itself.
  shot('question', prepare: teachQuestion);
  shot(
    'question answered',
    prepare: (app) {
      teachQuestion(app);
      app.server.on('POST $familyPath/checkins/question/answer', (_) {
        final ok = checkinJson(
          from: ['ayse', 'zeynep'],
          to: 'nermin',
          state: 'ok',
          endedBy: 'answer',
          ended: Duration.zero,
        );
        app.server.checkins([ok]);
        return ok;
      });
    },
    act: (tester, app) async {
      await tester.settle();
      await tester.tap(find.text(app.l10n.checkinsOk).last);
      await tester.settle();
    },
  );
  shot(
    'help is running',
    act: (tester, app) async {
      await app.phone.alert.startSos(kind: SosKind.sos);
      await tester.settle();
    },
  );
  shot(
    'help asked',
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    act: (tester, app) async {
      await tester.tap(find.text(app.l10n.simpleHelp));
      await tester.settle();
    },
  );
  shot(
    'help held',
    act: (tester, app) async {
      await tester.startGesture(
        tester.getCenter(find.text(app.l10n.simpleHelp)),
      );
      await tester.pump(const Duration(milliseconds: 1200));
    },
  );

  const call = '${Links.simple}/call';
  void teachPlaces(TestApp app, {List<Json> more = const []}) => bigButtons(
    app,
    more: more,
    change: {
      'mehmet': {'presence': presenceJson('ok', place: 'office')},
      'kemal': {'presence': presenceJson('ok', place: 'home')},
    },
  );
  shot(
    'call',
    path: call,
    looks: const [
      Look.tr,
      Look.trDark,
      Look.en,
      Look.ar,
      Look.trLarge,
      Look.trHuge,
    ],
    prepare: teachPlaces,
  );
  shot(
    'call twelve people',
    path: call,
    looks: [
      Look.tr.copyWith(size: const Size(360, 1500)),
      Look.trHuge,
    ],
    prepare: (app) => teachPlaces(app, more: sixMore()),
  );
  shot(
    'call twelve people gone on',
    path: call,
    looks: const [Look.tr, Look.trDark],
    prepare: (app) => teachPlaces(app, more: sixMore()),
    act: (tester, app) => goOn(tester, app, 1),
  );
  shot(
    'call twelve people at the end',
    path: call,
    prepare: (app) => teachPlaces(app, more: sixMore()),
    act: (tester, app) async {
      while (find.text(app.l10n.simpleMore).evaluate().isNotEmpty) {
        await goOn(tester, app, 1);
      }
    },
  );
  shot(
    'call one',
    path: call,
    prepare: (app) => bigButtons(app, who: ['nermin', 'ayse']),
  );
  shot(
    'call nobody',
    path: call,
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) => bigButtons(app, who: ['nermin']),
  );

  const meds = '${Links.simple}/meds';

  /// Due since 09:30.
  Json dueNow(String id, String name, String dose, {String? note}) => medJson(
    id,
    of: 'nermin',
    name: name,
    dose: dose,
    note: note,
    times: ['09:30'],
  );
  void teachMeds(
    TestApp app,
    List<Json> meds, {
    Map<String, Map<String, String>> went = const {},
    Map<String, Json> change = const {},
  }) {
    bigButtons(app, change: change);
    MedsServer(app, meds, went: went);
  }

  shot(
    'home with a dose that is due',
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app) => teachMeds(app, [
      dueNow('drops', 'Göz damlası', '2 damla'),
      bloodPressure(),
    ]),
  );
  shot(
    'home with a dose tonight',
    looks: [
      Look.tr,
      Look.de.copyWith(size: const Size(360, 640)),
    ],
    prepare: (app) => teachMeds(app, [bloodPressure()]),
  );
  shot(
    'medicines due',
    path: meds,
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app) => teachMeds(app, [
      dueNow('drops', 'Göz damlası', '2 damla', note: 'iki göze de'),
      dueNow('heart', 'Kalp ilacı', '1 tablet'),
    ]),
  );
  shot(
    'medicines nobody hears',
    path: meds,
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app) =>
        teachMeds(app, [bloodPressure(), calcium()], change: allOff),
  );
  shot(
    'medicine missed',
    path: meds,
    looks: const [Look.tr, Look.de],
    prepare: (app) => teachMeds(
      app,
      [bloodPressure()],
      went: {
        'pressure': {'0 09:00': 'missed'},
      },
    ),
  );
  shot(
    'medicine taken',
    path: meds,
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: (app) =>
        teachMeds(app, [dueNow('drops', 'Göz damlası', '2 damla')]),
    act: (tester, app) async {
      await tester.tap(find.text(app.l10n.simpleMedTook));
      await tester.settle();
    },
  );
  // The sentence comes from the server, in the language of the phone.
  for (final (looks, message) in const [
    (
      [Look.tr, Look.trDark, Look.trHuge],
      'Göz damlası: Ayşe bu dozu zaten alındı olarak işaretledi, saat 09:32.',
    ),
    (
      [Look.en],
      'Göz damlası: Ayşe already marked this dose as taken, at 09:32.',
    ),
  ]) {
    shot(
      'medicine marked before',
      path: meds,
      looks: looks,
      huge: const [],
      prepare: (app) {
        teachMeds(app, [dueNow('drops', 'Göz damlası', '2 damla')]);
        app.server.answer('POST $familyPath/doses/drops-0-0930', {
          'id': 'drops-0-0930',
          'counted': false,
          'reason': 'alreadyTaken',
          'message': message,
        });
      },
      act: (tester, app) async {
        await tester.tap(find.text(app.l10n.simpleMedTook));
        await tester.settle();
      },
    );
  }
  shot(
    'medicine put off',
    path: meds,
    prepare: (app) =>
        teachMeds(app, [dueNow('drops', 'Göz damlası', '2 damla')]),
    act: (tester, app) async {
      await tester.tap(find.text(app.l10n.simpleMedLater(n: 10)));
      await tester.settle();
    },
  );
  shot(
    'medicine not taken',
    path: meds,
    prepare: (app) => teachMeds(
      app,
      [bloodPressure()],
      went: {
        'pressure': {'0 09:00': 'missed'},
      },
    ),
    act: (tester, app) async {
      await tester.tap(find.text(app.l10n.simpleMedNot));
      await tester.settle();
    },
  );
  shot(
    'medicines of the day',
    path: meds,
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app) => teachMeds(
      app,
      [
        bloodPressure(),
        medJson(
          'iron',
          of: 'nermin',
          name: 'Demir hapı',
          note: 'aç karnına',
          times: ['07:30', '12:00'],
        ),
      ],
      went: {
        'iron': {'0 07:30': 'skipped'},
      },
    ),
  );
  shot('no medicines', path: meds, prepare: (app) => teachMeds(app, []));

  void teachCard(TestApp app, Json card) {
    bigButtons(app);
    CardServer(app, me: 'nermin', card: card);
  }

  shot(
    'health card',
    path: '${Links.simple}/health',
    looks: const [Look.tr, Look.trDark, Look.en, Look.de, Look.ar],
    prepare: (app) => teachCard(app, nerminsCard()),
  );
  void askForCard(TestApp app) {
    bigButtons(app);
    CardServer(
      app,
      me: 'nermin',
      hasAgreed: false,
      card: {
        ...emptyCardJson(),
        'asked': askedJson(by: 'ayse', what: 'card'),
      },
    );
  }

  shot('health question', path: Links.healthConsent, prepare: askForCard);
  shot(
    'health question at the end',
    path: Links.healthConsent,
    prepare: askForCard,
    act: (tester, app) async {
      while (find.text(app.l10n.simpleMore).evaluate().isNotEmpty) {
        await goOn(tester, app, 1);
      }
    },
  );
  shot(
    'health card empty',
    path: '${Links.simple}/health',
    prepare: (app) => teachCard(app, emptyCardJson()),
  );

  final ayse = withNermin('ayse');

  /// What Ayşe and Nermin have said to each other this morning.
  List<Json> morning(TestApp app, {bool isRead = false}) {
    String words(String tr, String en, String ar) =>
        switch (app.look.language) {
          FbLanguage.tr => tr,
          FbLanguage.ar => ar,
          _ => en,
        };
    return [
      fromAyse(
        'a0',
        words(
          'Uyandın mı anneciğim?',
          'Are you up, mum?',
          'هل استيقظتِ يا أمي؟',
        ),
        at: at(8, 5),
      ),
      toAyse(
        'a1',
        words('Uyandım, çay koydum', 'Yes, the tea is on', 'نعم، وضعت الشاي'),
        at: at(8, 12),
      ),
      fromAyse(
        'a2',
        words(
          'Akşama geliyoruz. Bir şey lazım mı?',
          'We’re coming tonight. Do you need anything?',
          'سنأتي مساءً. هل تحتاجين شيئًا؟',
        ),
        at: at(9, 20),
        isRead: isRead,
      ),
      messageJson(
        'a3',
        to: ayse,
        from: 'ayse',
        at: at(9, 21),
        voiceSeconds: 12,
        read: isRead ? ['nermin'] : [],
      ),
    ];
  }

  shot(
    'home with messages',
    looks: const [Look.tr, Look.trDark, Look.de, Look.ar, Look.trHuge],
    prepare: (app) => NerminsChat(app, ayse: morning(app)),
  );
  shot(
    'home with messages and a dose',
    prepare: (app) {
      NerminsChat(app, ayse: morning(app));
      MedsServer(app, [dueNow('drops', 'Göz damlası', '2 damla')]);
    },
  );
  shot(
    'messages new',
    path: bigChat(ayse),
    looks: const [
      Look.tr,
      Look.trDark,
      Look.en,
      Look.de,
      Look.ar,
      Look.trLarge,
      Look.trHuge,
      Look.arHuge,
    ],
    prepare: (app) => NerminsChat(app, ayse: morning(app)),
  );
  shot(
    'messages read',
    path: bigChat(ayse),
    looks: [
      Look.tr,
      Look.trDark,
      Look.tr.copyWith(size: const Size(360, 640)),
    ],
    prepare: (app) => NerminsChat(
      app,
      ayse: [
        ...morning(app, isRead: true),
        toAyse('a4', 'Ekmek alır mısınız?', at: at(9, 30)),
      ],
    ),
  );
  shot(
    'messages of the family and news elsewhere',
    path: bigChat(familyId),
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: (app) => NerminsChat(
      app,
      ayse: morning(app),
      family: [
        for (final message in ChatSamples(app.look.language).family)
          {
            ...message,
            'readBy': ['nermin'],
          },
      ],
    ),
  );
  shot(
    'messages none',
    path: bigChat(familyId),
    looks: const [Look.tr, Look.trHuge],
    prepare: NerminsChat.new,
  );
  shot(
    'messages closed',
    path: bigChat(ayse),
    prepare: (app) => NerminsChat(
      app,
      ayse: morning(app, isRead: true),
      change: {
        ayse: {'writable': false},
      },
    ),
  );
  Future<void> tap(WidgetTester tester, String words) async {
    await tester.tap(find.text(words).last);
    await tester.settle();
  }

  shot(
    'messages people',
    path: bigChat(ayse),
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: (app) => NerminsChat(
      app,
      ayse: morning(app, isRead: true),
      family: [messageJson('f1', from: 'can', at: at(9, 0), body: 'Günaydın')],
      members: {
        'mehmet': {'presence': presenceJson('paused', off: true)},
      },
    ),
    act: (tester, app) => tap(tester, app.l10n.simpleChatPeople),
  );
  shot(
    'messages replies',
    path: bigChat(ayse),
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app) => NerminsChat(app, ayse: morning(app)),
    act: (tester, app) => tap(tester, app.l10n.simpleChatReply),
  );
  shot(
    'messages writing',
    path: bigChat(ayse),
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) => NerminsChat(app, ayse: morning(app)),
    act: (tester, app) async {
      await tap(tester, app.l10n.simpleChatReply);
      await tester.ensureVisible(find.text(app.l10n.simpleChatOwn));
      await tester.pump();
      await tap(tester, app.l10n.simpleChatOwn);
      await tester.enterText(
        find.byType(TextField),
        'Börek yaptım, bekliyorum',
      );
      await tester.settle();
    },
  );
  shot(
    'messages sent',
    path: bigChat(ayse),
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app) => NerminsChat(app, ayse: morning(app)),
    act: (tester, app) async {
      await tap(tester, app.l10n.simpleChatReply);
      await tester.tap(find.byType(BigTile).first);
      await tester.settle();
    },
  );
  shot(
    'messages sent to somebody whose app is off',
    path: bigChat(ayse),
    looks: const [Look.tr, Look.trDark, Look.en, Look.de, Look.ar],
    prepare: (app) => NerminsChat(
      app,
      ayse: morning(app),
      members: {
        'ayse': {'presence': presenceJson('paused', off: true)},
      },
    ),
    act: (tester, app) async {
      await tap(tester, app.l10n.simpleChatReply);
      await tester.tap(find.byType(BigTile).first);
      await tester.settle();
    },
  );
  shot(
    'messages waiting for the internet',
    path: bigChat(ayse),
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) => NerminsChat(app, ayse: morning(app)),
    act: (tester, app) async {
      app.setOnline(false);
      await tester.settle();
      await tap(tester, app.l10n.simpleChatReply);
      await tester.tap(find.byType(BigTile).first);
      await tester.settle();
    },
  );
  void refuse(TestApp app, FakeError error) {
    NerminsChat(app, ayse: morning(app));
    app.server.on('POST ${conversation(ayse)}/messages', (_) => throw error);
  }

  Future<void> sendFirst(WidgetTester tester, TestApp app) async {
    await tap(tester, app.l10n.simpleChatReply);
    await tester.tap(find.byType(BigTile).first);
    await tester.settle();
  }

  shot(
    'messages refused',
    path: bigChat(ayse),
    looks: const [Look.tr, Look.trDark, Look.ar],
    prepare: (app) => refuse(
      app,
      FakeError(
        403,
        'forbidden',
        message: ChatSamples(app.look.language).closed,
      ),
    ),
    act: sendFirst,
  );
  shot(
    'messages refused for now',
    path: bigChat(ayse),
    prepare: (app) => refuse(app, const FakeError(409, 'conflict')),
    act: sendFirst,
  );
  shot(
    'messages listening',
    path: bigChat(ayse),
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app) {
      usePhoneFolder();
      NerminsChat(app, ayse: morning(app));
    },
    act: (tester, app) async {
      final microphone = FakeMicrophone();
      // The time stands still in pictures.
      final start = tester.binding.clock.now();
      DateTime now() =>
          shotTime.add(tester.binding.clock.now().difference(start));
      await withClock(Clock(now), () async {
        await tester.tap(find.text(app.l10n.simpleChatTalk));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));
        microphone.hear(wave.take(12));
        await tester.pump(const Duration(seconds: 7));
        await tester.pump(const Duration(milliseconds: 400));
      });
    },
  );
  shot(
    'messages microphone forbidden',
    path: bigChat(ayse),
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) => NerminsChat(app, ayse: morning(app)),
    act: (tester, app) async {
      FakeMicrophone(isAllowedAlready: false, saysYes: false);
      await tap(tester, app.l10n.simpleChatTalk);
    },
  );

  shot(
    'introduction',
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app) => bigButtons(app, isNew: true),
  );
  shot(
    'leaving',
    looks: const [Look.tr, Look.trDark, Look.de, Look.ar, Look.trHuge],
    act: (tester, app) async {
      await tester.tap(find.byIcon(FbIcons.gearSix));
      await tester.settle();
    },
  );
  shot(
    'leaving without internet',
    act: (tester, app) async {
      app.setOnline(false);
      await tester.tap(find.byIcon(FbIcons.gearSix));
      await tester.settle();
      await tester.tap(find.text(app.l10n.simpleLeaveYes));
      await tester.settle();
    },
  );
  shot(
    'suggestion',
    looks: const [Look.tr, Look.trDark, Look.en, Look.trHuge],
    act: (tester, app) async {
      final navigator = tester.state<NavigatorState>(
        find.byType(Navigator).first,
      );
      unawaited(
        navigator.push(
          MaterialPageRoute<void>(builder: (_) => const BigSuggestion()),
        ),
      );
      await tester.settle();
    },
  );
}
