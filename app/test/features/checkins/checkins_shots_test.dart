import 'package:fambrella/features/checkins/data/paths.dart';

import '../../support/app.dart';

const _path = '/checkins/question';

/// The question as in `docs/SCREENS.md`, "f-safety": Ayşe asks her mother Nermin. Kemal
/// hears it first when she does not answer.
void main() {
  shotGroup('checkins');

  const looks = Look.all;
  const few = [Look.tr, Look.trDark, Look.deLarge, Look.ar];

  void shot(
    String name,
    Json question, {
    String me = 'ayse',
    String path = _path,
    List<Look> looks = few,
    Future<void> Function(WidgetTester tester, TestApp app)? act,
    void Function(TestApp app)? prepare,
  }) => shotScreen(
    'checkins',
    name,
    path,
    me: me,
    looks: looks,
    prepare: (app) {
      app.server.checkins([question]);
      prepare?.call(app);
    },
    act: act,
  );

  // What Nermin sees.

  Json toNermin({
    String kind = 'ask',
    List<String> from = const ['ayse'],
    Duration asked = const Duration(minutes: 5),
    Duration? quiet,
    String? note,
    String state = 'open',
    String? endedBy,
    String? closedBy,
    String? answer,
    List<Json> told = const [],
  }) => checkinJson(
    kind: kind,
    from: from,
    to: 'nermin',
    asked: asked,
    shown: asked,
    quiet: quiet,
    note: note,
    first: const ['kemal'],
    state: state,
    endedBy: endedBy,
    ended: endedBy == null ? null : Duration.zero,
    closedBy: closedBy,
    answer: answer,
    told: told,
  );

  shot('question', toNermin(), me: 'nermin', looks: looks);
  shot(
    'question-first',
    toNermin(asked: const Duration(seconds: 30), note: 'İlaçlarını aldın mı?'),
    me: 'nermin',
  );
  shot(
    'question-many',
    toNermin(
      from: ['ayse', 'mehmet', 'zeynep', 'can'],
      note: 'Seni merak ettik',
    ),
    me: 'nermin',
  );
  shot(
    'question-quiet',
    toNermin(kind: 'inactivity', from: [], quiet: const Duration(hours: 13)),
    me: 'nermin',
  );
  shot(
    'question-late',
    toNermin(kind: 'trip_late', from: []),
    me: 'nermin',
    looks: const [Look.tr, Look.de],
  );
  shot(
    'answered',
    toNermin(state: 'ok', endedBy: 'answer'),
    me: 'nermin',
    looks: looks,
  );
  shot(
    'answered-words',
    toNermin(state: 'ok', endedBy: 'answer', answer: 'Mutfaktaydım, duymadım'),
    me: 'nermin',
    looks: const [Look.tr, Look.trDark],
  );
  shot(
    'answered-later',
    toNermin(),
    me: 'nermin',
    looks: const [Look.tr, Look.deLarge],
    act: (tester, app) async {
      app.setOnline(false);
      await tester.pump();
      await tester.tap(find.widgetWithText(FbButton, app.l10n.checkinsOk));
    },
  );
  shot(
    'helped',
    toNermin(
      state: 'help',
      endedBy: 'answer',
      told: [
        toldJson('kemal', Duration.zero),
        toldJson('ayse', Duration.zero, reached: Duration.zero),
      ],
    ),
    me: 'nermin',
    looks: looks,
  );
  shot(
    'closed',
    toNermin(kind: 'inactivity', from: [], state: 'ok', endedBy: 'activity'),
    me: 'nermin',
    looks: const [Look.tr, Look.ar],
  );
  shot(
    'closed-unanswered',
    checkinJson(
      from: const ['ayse'],
      to: 'nermin',
      asked: const Duration(hours: 13),
      shown: const Duration(hours: 13),
      first: const ['kemal'],
      state: 'expired',
      ended: const Duration(hours: 1),
    ),
    me: 'nermin',
    looks: const [Look.tr],
  );
  shot(
    'taken-back',
    toNermin(state: 'cancelled', endedBy: 'withdrawn', closedBy: 'ayse'),
    me: 'nermin',
    looks: const [Look.tr, Look.trHuge],
  );

  // What Ayşe sees.

  Json asked({
    Duration asked = const Duration(minutes: 6),
    Duration? shown = const Duration(minutes: 6),
    bool reachable = true,
    String state = 'open',
    String? endedBy,
    String? answer,
    String? closedBy,
    List<Json> told = const [],
  }) => checkinJson(
    to: 'nermin',
    asked: asked,
    shown: shown,
    reachable: reachable,
    first: const ['kemal'],
    state: state,
    endedBy: endedBy,
    ended: endedBy == null ? null : const Duration(minutes: 1),
    answer: answer,
    closedBy: closedBy,
    told: told,
  );
  final kemalKnows = [
    for (final id in ['kemal', 'ayse'])
      toldJson(id, const Duration(minutes: 2), reached: Duration.zero),
  ];

  shot('asked', asked(), looks: looks);
  shot(
    'asked-told',
    asked(asked: const Duration(minutes: 12), told: kemalKnows),
    looks: looks,
  );
  shot(
    'asked-ok',
    asked(state: 'ok', endedBy: 'answer', answer: 'Mutfaktaydım, duymadım'),
    looks: looks,
  );
  shot('asked-unreachable', asked(shown: null, reachable: false));
  shot(
    'asked-help',
    asked(
      state: 'help',
      endedBy: 'answer',
      told: [toldJson('kemal', const Duration(minutes: 1))],
    ),
  );
  shot(
    'asked-settled',
    asked(
      asked: const Duration(minutes: 12),
      state: 'cancelled',
      endedBy: 'settled',
      closedBy: 'mehmet',
      told: kemalKnows,
    ),
    looks: const [Look.tr, Look.en],
  );

  List<Json> many({required bool isOver}) => [
    for (final (i, id) in everybody.skip(1).indexed)
      isOver || i.isOdd
          ? checkinJson(
              id: 'to-$id',
              to: id,
              state: 'ok',
              endedBy: 'answer',
              ended: Duration(minutes: 2 - i ~/ 3),
              answer: id == 'zeynep' ? 'Kütüphanedeyim' : null,
            )
          : checkinJson(id: 'to-$id', to: id, reachable: id != 'kemal'),
  ];
  for (final isOver in [false, true]) {
    shotScreen(
      'checkins',
      isOver ? 'everybody-ok' : 'everybody',
      checkinsPath,
      looks: isOver ? const [Look.tr] : looks,
      prepare: (app) => app.server.checkins(many(isOver: isOver)),
    );
  }
  shotScreen(
    'checkins',
    'everybody-app-off',
    checkinsPath,
    looks: const [Look.tr, Look.deLarge],
    prepare: (app) => app.server
      ..checkins(many(isOver: false).skip(1).toList())
      ..answer(
        'GET $familyPath',
        familyJson(
          change: {
            'mehmet': {
              'presence': {'state': 'paused', 'off': true},
            },
          },
        ),
      ),
  );
  shotScreen(
    'checkins',
    'nobody',
    checkinsPath,
    looks: const [Look.tr, Look.trDark],
  );
  shotScreen(
    'checkins',
    'not-sent',
    askPath('nermin'),
    looks: const [Look.tr, Look.deLarge],
    prepare: (app) => app.server.on(
      'POST $familyPath/checkins',
      (_) => throw const FakePage(502),
    ),
  );

  // At home.

  shotScreen(
    'checkins',
    'home-question',
    Links.home,
    me: 'nermin',
    looks: const [
      ...looks,
      Look(language: FbLanguage.de, textScale: 2),
    ],
    prepare: (app) => app.server.checkins([toNermin()]),
  );
  shotScreen(
    'checkins',
    'home-asked',
    Links.home,
    prepare: (app) => app.server.checkins([
      asked(asked: const Duration(minutes: 12), told: kemalKnows),
    ]),
    looks: few,
  );
  shotScreen(
    'checkins',
    'home-help',
    Links.home,
    prepare: (app) => app.server.checkins([
      asked(state: 'help', endedBy: 'answer'),
      checkinJson(id: 'can', to: 'can'),
      checkinJson(id: 'kemal', reachable: false),
    ]),
    looks: const [Look.tr, Look.trDark, Look.trHuge],
  );
}
