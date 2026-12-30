import 'package:clock/clock.dart';
import 'package:fambrella/features/checkins/data/question_words.dart';

import '../../support/app.dart';

const _asked = Duration(minutes: 3);
const _shown = Duration(minutes: 2);

/// Ayşe holds the phone and has asked Kemal at 09:38. It is 09:41.
void main() {
  setUpAll(FbFormat.prepare);

  QuestionWords words(
    Json question, {
    Json? family,
    FbLanguage language = FbLanguage.tr,
  }) => QuestionWords(
    Checkin.fromJson(question),
    FamilyState.fromJson(family ?? familyJson()),
    FbFormat(language),
  );

  /// "09:38 Sordun <- lit", faces and what is still missing behind it.
  List<String> lines(QuestionWords words) => [
    for (final step in words.steps)
      [
        '${words.format.clock(step.at)} ${step.text}',
        if (step.detail != null) '| ${step.detail}',
        if (step.people.isNotEmpty)
          '(${step.people.map((one) => one.name).join(', ')})',
        if (step.state == FbTimeState.lit) '<- now',
        if (step.state == FbTimeState.alarm) '<- help',
        if (step.state == FbTimeState.past) '- over',
      ].join(' '),
  ];

  void says(
    String description,
    Json Function() question,
    String title,
    List<String> steps, {
    Json Function()? family,
    FbLanguage language = FbLanguage.tr,
  }) => test(description, () {
    withClock(Clock.fixed(shotTime), () {
      final said = words(
        question(),
        family: family?.call(),
        language: language,
      );
      expect(said.title, title);
      expect(lines(said), steps);
    });
  });

  group('on its way', () {
    says(
      'just asked: what comes next, and who hears it',
      () => checkinJson(shown: _shown, first: ['mehmet']),
      'Kemal henüz yanıt vermedi',
      [
        '09:38 Sordun, telefonuna ulaştı <- now',
        '09:43 Daha yüksek sesle sorulacak',
        '09:48 Mehmet haber alacak (Mehmet)',
        '09:58 Bütün aile haber alacak (Zeynep, Can, Nermin)',
      ],
    );

    says(
      'the phone has not got it yet',
      checkinJson,
      'Kemal henüz yanıt vermedi',
      [
        '09:38 Sordun, telefonuna henüz ulaşmadı <- now',
        '09:43 Daha yüksek sesle sorulacak',
        '09:48 Sana haber vereceğiz',
        '09:58 Bütün aile haber alacak (Mehmet, Zeynep, Can, Nermin)',
      ],
    );

    says(
      'a phone that cannot be reached is no person who does not answer',
      () => checkinJson(reachable: false),
      'Kemal: telefonuna ulaşılamıyor',
      [
        // It will not ring there, so nobody says that it is asked louder.
        '09:38 Sordun, telefonuna henüz ulaşmadı <- now',
        '09:48 Sana haber vereceğiz',
        '09:58 Bütün aile haber alacak (Mehmet, Zeynep, Can, Nermin)',
      ],
    );

    says(
      'and later it is still not asked louder there',
      () => checkinJson(
        asked: const Duration(minutes: 6),
        reachable: false,
        first: ['mehmet'],
      ),
      'Kemal: telefonuna ulaşılamıyor',
      [
        '09:35 Sordun, telefonuna henüz ulaşmadı <- now',
        '09:45 Mehmet haber alacak (Mehmet)',
        '09:55 Bütün aile haber alacak (Zeynep, Can, Nermin)',
      ],
    );

    says(
      'whoever may not sound a siren there only asks once more',
      () => checkinJson(
        asked: const Duration(minutes: 6),
        shown: const Duration(minutes: 6),
        first: ['mehmet'],
        loud: false,
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:35 Sordun, telefonuna ulaştı - over',
        '09:40 Yeniden soruluyor <- now',
        '09:45 Mehmet haber alacak (Mehmet)',
        '09:55 Bütün aile haber alacak (Zeynep, Can, Nermin)',
      ],
    );

    says(
      'the close contacts know it, one phone has not got it yet',
      () => checkinJson(
        asked: const Duration(minutes: 12),
        shown: const Duration(minutes: 12),
        first: ['mehmet', 'nermin'],
        told: [
          for (final id in ['mehmet', 'nermin', 'ayse'])
            toldJson(
              id,
              const Duration(minutes: 2),
              reached: id == 'nermin' ? null : const Duration(minutes: 2),
            ),
        ],
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:29 Sordun, telefonuna ulaştı - over',
        '09:34 Daha yüksek sesle soruldu - over',
        '09:39 Mehmet ve Nermin haber aldı | Nermin: telefonuna henüz ulaşmadı (Mehmet, Nermin) <- now',
        '09:49 Bütün aile haber alacak (Zeynep, Can)',
      ],
    );

    says(
      'nobody of them was reached: everybody else heard it 20 s later',
      () => checkinJson(
        asked: const Duration(minutes: 11),
        shown: const Duration(minutes: 11),
        first: ['mehmet'],
        told: [
          toldJson('mehmet', const Duration(seconds: 60)),
          toldJson('ayse', const Duration(seconds: 60), reached: Duration.zero),
          for (final id in ['zeynep', 'can', 'nermin'])
            toldJson(id, const Duration(seconds: 40), reached: Duration.zero),
        ],
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:30 Sordun, telefonuna ulaştı - over',
        '09:35 Daha yüksek sesle soruldu - over',
        '09:40 Mehmet henüz haber almadı | Telefonuna henüz ulaşmadı (Mehmet) - over',
        '09:40 Bütün aile haber aldı (Zeynep, Can, Nermin) <- now',
      ],
    );

    says(
      'two of them, and neither phone has got it',
      () => checkinJson(
        asked: const Duration(minutes: 12),
        shown: const Duration(minutes: 12),
        first: ['mehmet', 'nermin'],
        told: [
          for (final id in ['mehmet', 'nermin'])
            toldJson(id, const Duration(minutes: 2)),
        ],
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:29 Sordun, telefonuna ulaştı - over',
        '09:34 Daha yüksek sesle soruldu - over',
        '09:39 Mehmet ve Nermin henüz haber almadı (Mehmet, Nermin) <- now',
        '09:49 Bütün aile haber alacak (Zeynep, Can)',
      ],
    );

    says(
      'the whole family knows it',
      () => checkinJson(
        asked: const Duration(minutes: 25),
        shown: const Duration(minutes: 25),
        first: ['mehmet'],
        told: [
          for (final id in ['mehmet', 'ayse'])
            toldJson(id, const Duration(minutes: 15), reached: Duration.zero),
          for (final id in ['zeynep', 'can', 'nermin'])
            toldJson(
              id,
              const Duration(minutes: 5),
              reached: id == 'can' ? null : Duration.zero,
            ),
        ],
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:16 Sordun, telefonuna ulaştı - over',
        '09:21 Daha yüksek sesle soruldu - over',
        '09:26 Mehmet haber aldı (Mehmet) - over',
        '09:36 Bütün aile haber aldı | Can: telefonuna henüz ulaşmadı (Zeynep, Can, Nermin) <- now',
      ],
    );

    says(
      'nobody is chosen to hear it first, so everybody does',
      () => checkinJson(shown: _shown, first: const []),
      'Kemal henüz yanıt vermedi',
      [
        '09:38 Sordun, telefonuna ulaştı <- now',
        '09:43 Daha yüksek sesle sorulacak',
        '09:48 Bütün aile haber alacak (Mehmet, Zeynep, Can, Nermin)',
      ],
    );

    says(
      'in a family of three no step stands there that will not come',
      () => checkinJson(shown: _shown, first: ['ayse', 'mehmet']),
      'Kemal henüz yanıt vermedi',
      [
        '09:38 Sordun, telefonuna ulaştı <- now',
        '09:43 Daha yüksek sesle sorulacak',
        '09:48 Mehmet haber alacak (Mehmet)',
      ],
      family: () => familyJson(who: const ['ayse', 'mehmet', 'kemal']),
    );

    says(
      'with two in the family it is me who hears it',
      () => checkinJson(shown: _shown),
      'Kemal henüz yanıt vermedi',
      [
        '09:38 Sordun, telefonuna ulaştı <- now',
        '09:43 Daha yüksek sesle sorulacak',
        '09:48 Sana haber vereceğiz',
      ],
      family: () => familyJson(who: const ['ayse', 'kemal']),
    );
  });

  group('not by me alone', () {
    says(
      'two have asked',
      () => checkinJson(
        from: ['mehmet', 'ayse'],
        shown: _shown,
        first: ['nermin'],
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:38 Sen ve Mehmet sordunuz | Telefonuna ulaştı (Mehmet) <- now',
        '09:43 Daha yüksek sesle sorulacak',
        '09:48 Nermin haber alacak (Nermin)',
        '09:58 Bütün aile haber alacak (Zeynep, Can)',
      ],
    );

    says(
      'I was told, somebody else has asked',
      () => checkinJson(
        from: ['zeynep'],
        asked: const Duration(minutes: 12),
        shown: const Duration(minutes: 12),
        first: ['ayse', 'mehmet'],
        told: [
          for (final id in ['ayse', 'mehmet', 'zeynep'])
            toldJson(id, const Duration(minutes: 2), reached: Duration.zero),
        ],
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:29 Zeynep sordu | Telefonuna ulaştı (Zeynep) - over',
        '09:34 Daha yüksek sesle soruldu - over',
        '09:39 Sen ve Mehmet haber aldınız (Mehmet) <- now',
        '09:49 Bütün aile haber alacak (Can, Nermin)',
      ],
    );

    says(
      'I am one of several who hear it first',
      () => checkinJson(
        from: ['zeynep'],
        shown: _shown,
        first: ['ayse', 'mehmet', 'nermin'],
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:38 Zeynep sordu | Telefonuna ulaştı (Zeynep) <- now',
        '09:43 Daha yüksek sesle sorulacak',
        '09:48 Sen, Mehmet ve Nermin haber alacaksınız (Mehmet, Nermin)',
        '09:58 Can haber alacak (Can)',
      ],
    );

    says(
      'in a family of three both have asked, so there is nobody else',
      () => checkinJson(from: ['ayse', 'mehmet'], shown: _shown),
      'Kemal henüz yanıt vermedi',
      [
        '09:38 Sen ve Mehmet sordunuz | Telefonuna ulaştı (Mehmet) <- now',
        '09:43 Daha yüksek sesle sorulacak',
        '09:48 Sana haber vereceğiz',
      ],
      family: () => familyJson(who: const ['ayse', 'mehmet', 'kemal']),
    );

    says(
      'and then both are told',
      () => checkinJson(
        from: ['ayse', 'mehmet'],
        asked: const Duration(minutes: 12),
        shown: const Duration(minutes: 12),
        told: [
          for (final id in ['ayse', 'mehmet'])
            toldJson(id, const Duration(minutes: 2)),
        ],
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:29 Sen ve Mehmet sordunuz | Telefonuna ulaştı (Mehmet) - over',
        '09:34 Daha yüksek sesle soruldu - over',
        '09:39 Sana haber verdik <- now',
      ],
      family: () => familyJson(who: const ['ayse', 'mehmet', 'kemal']),
    );

    says(
      'the server asked because nothing moved',
      () => checkinJson(
        kind: 'inactivity',
        from: const [],
        asked: const Duration(minutes: 12),
        quiet: const Duration(hours: 5),
        shown: const Duration(minutes: 12),
        told: [toldJson('ayse', const Duration(minutes: 2))],
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:29 Hareket görmeyince sorduk | Telefonuna ulaştı - over',
        '09:34 Daha yüksek sesle soruldu - over',
        '09:39 Sana haber verdik <- now',
        '09:49 Bütün aile haber alacak (Mehmet, Zeynep, Can, Nermin)',
      ],
    );

    says(
      'of a trip I do not follow I do not learn who follows it',
      () => checkinJson(kind: 'trip_late', shown: _shown, first: const []),
      'Kemal henüz yanıt vermedi',
      [
        '09:38 Varış saati geçince sorduk | Telefonuna ulaştı <- now',
        '09:43 Daha yüksek sesle sorulacak',
        '09:58 Bütün aile haber alacak (Mehmet, Zeynep, Can, Nermin)',
      ],
    );

    says(
      'whoever asked has left the family',
      () => checkinJson(
        from: ['elif'],
        asked: const Duration(minutes: 12),
        shown: const Duration(minutes: 12),
        told: [toldJson('ayse', const Duration(minutes: 2))],
      ),
      'Kemal henüz yanıt vermedi',
      [
        '09:29 Ailenden biri sordu | Telefonuna ulaştı - over',
        '09:34 Daha yüksek sesle soruldu - over',
        '09:39 Sana haber verdik <- now',
        '09:49 Bütün aile haber alacak (Mehmet, Zeynep, Can, Nermin)',
      ],
    );
  });

  group('over', () {
    Json ended(
      String state,
      String? by, {
      String? answer,
      String? closedBy,
      List<Json> told = const [],
    }) => checkinJson(
      asked: const Duration(minutes: 9),
      shown: const Duration(minutes: 9),
      state: state,
      endedBy: by,
      ended: const Duration(minutes: 2),
      answer: answer,
      closedBy: closedBy,
      told: told,
    );
    const before = [
      '09:32 Sordun - over',
      '09:37 Daha yüksek sesle soruldu - over',
    ];

    says(
      'fine, in their own words',
      () => ended('ok', 'answer', answer: 'Mutfaktaydım, duymadım'),
      'Kemal iyi',
      [...before, '09:39 “Mutfaktaydım, duymadım” (Kemal)'],
    );
    says('fine, without words', () => ended('ok', 'answer'), 'Kemal iyi', [
      ...before,
      '09:39 İyiyim (Kemal)',
    ]);
    says(
      'they have used their phone',
      () => ended('ok', 'activity'),
      'Kemal telefonunu kullandı',
      [...before, '09:39 Telefonunu kullandı'],
    );
    says('they have arrived', () => ended('ok', 'arrival'), 'Kemal vardı', [
      ...before,
      '09:39 Vardı',
    ]);
    says(
      'they need help, and who knows it',
      () => ended(
        'help',
        'answer',
        told: [
          toldJson('ayse', const Duration(minutes: 2), reached: Duration.zero),
          toldJson('mehmet', const Duration(minutes: 2)),
        ],
      ),
      'Kemal yardım istiyor',
      [
        ...before,
        '09:39 Yardım lazım (Kemal) <- help',
        '09:39 Mehmet henüz haber almadı | Telefonuna henüz ulaşmadı (Mehmet)',
      ],
    );
    says(
      'an SOS has taken over',
      () => ended('help', 'sos'),
      'Kemal yardım istiyor',
      [...before, '09:39 SOS başladı (Kemal) <- help'],
    );
    says(
      'I took it back',
      () => ended('cancelled', 'withdrawn', closedBy: 'ayse'),
      'Kemal yanıt vermedi',
      [...before, '09:39 Soruyu geri aldın'],
    );
    says(
      'somebody has talked to them, which is not their answer',
      () => ended('cancelled', 'settled', closedBy: 'mehmet'),
      'Mehmet, Kemal ile konuştu',
      [...before, '09:39 Mehmet: “Konuştum, iyi” (Mehmet)'],
    );
    says(
      'I have talked to them',
      () => ended('cancelled', 'settled', closedBy: 'ayse'),
      'Kemal ile konuştun',
      [...before, '09:39 “Konuştum, iyi” dedin'],
    );
    says(
      'twelve hours have passed, also if this phone did not hear of it',
      () => checkinJson(
        asked: const Duration(hours: 12, minutes: 4),
        shown: const Duration(hours: 12),
        first: ['mehmet'],
        step: 3,
        told: [toldJson('mehmet', const Duration(hours: 11, minutes: 54))],
      ),
      'Kemal yanıt vermedi',
      [
        '21:37 Sordun - over',
        '21:42 Daha yüksek sesle soruldu - over',
        '21:47 Mehmet haber almadı (Mehmet) - over',
        '09:37 12 saat geçti, soru kapandı',
      ],
    );
  });

  test('one line in a list says how it stands', () {
    withClock(Clock.fixed(shotTime), () {
      String line(Json question) => words(question).line;
      expect(line(checkinJson()), '3 dakikadır yanıt yok');
      expect(
        line(checkinJson(asked: const Duration(seconds: 20))),
        'Şimdi soruldu',
      );
      expect(line(checkinJson(reachable: false)), 'Telefonuna ulaşılamıyor');
      expect(line(checkinJson(state: 'expired')), 'Yanıt vermedi');
      expect(
        line(checkinJson(state: 'ok', endedBy: 'answer', ended: _asked)),
        'İyiyim',
      );
    });
  });

  says(
    'in English with one and with several',
    () => checkinJson(
      from: ['ayse', 'mehmet'],
      asked: const Duration(minutes: 12),
      shown: const Duration(minutes: 12),
      first: ['nermin'],
      told: [
        for (final id in ['nermin', 'mehmet', 'ayse'])
          toldJson(id, const Duration(minutes: 2)),
      ],
    ),
    'Kemal hasn’t answered yet',
    [
      '09:29 You and Mehmet asked | The phone received it (Mehmet) - over',
      '09:34 Asked again, louder - over',
      '09:39 Nermin has not been told yet | Not on the phone yet (Nermin) <- now',
      '09:49 The whole family will be told (Zeynep, Can)',
    ],
    language: FbLanguage.en,
  );
}
