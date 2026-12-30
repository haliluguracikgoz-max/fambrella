import 'dart:async';

import 'package:fambrella/features/health/health_links.dart';
import 'package:flutter/material.dart' show TextField;

import '../../support/app.dart';
import '../meds/meds_samples.dart';
import '../simple/simple_samples.dart';
import 'health_samples.dart';

const _short = [Look.tr, Look.trHuge];
final String _nermins = HealthLinks.of('nermin');

void _mine(TestApp app) => CardServer(app);

void _empty(TestApp app) =>
    CardServer(app, card: emptyCardJson(contacts: [mehmetToCall]));

void Function(TestApp app) _asked(String what) => (app) {
  MedsServer(app, []);
  CardServer(
    app,
    hasAgreed: false,
    card: {
      ...emptyCardJson(contacts: [mehmetToCall]),
      'asked': askedJson(by: 'mehmet', what: what),
    },
  );
};

Future<void> _tap(WidgetTester tester, Finder what) async {
  if (what.hitTestable().evaluate().isEmpty) {
    await tester.ensureVisible(what);
    await tester.pump();
  }
  await tester.tap(what);
  await tester.settle();
}

void main() {
  shotGroup('health');

  // The question, and what was answered.
  shotScreen(
    'health',
    'consent',
    Links.healthConsent,
    prepare: (app) => CardServer(app, hasAgreed: false, card: emptyCardJson()),
  );
  shotScreen(
    'health',
    'consent asked',
    Links.healthConsent,
    prepare: _asked('medicine'),
  );
  void bigQuestion(TestApp app) {
    bigButtons(app);
    MedsServer(app, []);
    CardServer(
      app,
      me: 'nermin',
      hasAgreed: false,
      card: {
        ...emptyCardJson(),
        'asked': askedJson(by: 'ayse', what: 'medicine'),
      },
    );
  }

  shotScreen(
    'health',
    'consent big buttons',
    Links.healthConsent,
    me: 'nermin',
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: bigQuestion,
  );
  shotScreen(
    'health',
    'consent big buttons read',
    Links.healthConsent,
    me: 'nermin',
    looks: const [Look.trHuge],
    prepare: bigQuestion,
    act: (tester, app) async {
      final more = find.text(app.l10n.simpleMore);
      while (more.evaluate().isNotEmpty) {
        await tester.tap(more);
        await tester.settle();
      }
    },
  );
  shotScreen('health', 'consent given', Links.healthConsent, prepare: _mine);
  shotScreen(
    'health',
    'consent back',
    Links.healthConsent,
    looks: _short,
    prepare: _mine,
    act: (tester, app) => _tap(tester, find.text(app.l10n.healthBack)),
  );
  shotScreen(
    'health',
    'consent offline',
    Links.healthConsent,
    looks: _short,
    prepare: (app) => CardServer(app, hasAgreed: false, card: emptyCardJson()),
    act: (tester, app) async {
      app.setOnline(false);
      await _tap(tester, find.text(app.l10n.healthAgree));
    },
  );
  shotScreen(
    'health',
    'later',
    Links.healthConsent,
    looks: const [Look.tr, Look.en],
    prepare: _asked('medicine'),
    act: (tester, app) => _tap(tester, find.text(app.l10n.coreNotNow)),
  );
  shotScreen(
    'health',
    'asked medicines',
    '/meds',
    looks: _short,
    prepare: _asked('medicine'),
  );
  shotScreen(
    'health',
    'asked card',
    Links.health,
    looks: _short,
    prepare: _asked('card'),
  );

  // One's own card.
  shotScreen('health', 'card', Links.health, prepare: _mine);
  shotScreen(
    'health',
    'card off',
    Links.health,
    looks: const [Look.tr],
    prepare: (app) => CardServer(
      app,
      card: {
        ...fullCardJson(),
        'showOnLockScreen': false,
        'includeMeds': false,
      },
    ),
  );
  shotScreen('health', 'card empty', Links.health, prepare: _empty);
  shotScreen(
    'health',
    'card long',
    Links.health,
    looks: const [Look.tr, Look.ar, Look.trHuge],
    prepare: (app) {
      app.server.answer(
        'GET $familyPath',
        familyJson(
          change: {
            'ayse': {'displayName': 'Ayşe Nur Karamanlıoğlu Yılmazer'},
          },
        ),
      );
      CardServer(
        app,
        card: {
          ...fullCardJson(),
          'bloodType': 'AB-',
          'allergies': [
            'Penisilin ve benzeri antibiyotikler',
            'Yer fıstığı',
            'Arı sokması',
          ],
          'conditions': ['Tip 1 diyabet', 'Yüksek tansiyon'],
          'notes':
              'İnsülin iğnem mutfaktaki dolabın üst rafında. Şekerim '
              'düşerse önce meyve suyu verin, sonra Mehmet’i arayın.',
        },
      );
    },
  );
  shotScreen(
    'health',
    'card loading',
    Links.health,
    looks: const [Look.tr],
    prepare: (app) => app.server.on(
      'GET $familyPath/members/ayse/health-card',
      (_) => Completer<Object?>().future,
    ),
  );
  shotScreen(
    'health',
    'card never seen',
    Links.health,
    looks: _short,
    prepare: (app) => app.setOnline(false),
  );

  // Somebody else's.
  shotScreen(
    'health',
    'other waiting',
    _nermins,
    looks: _short,
    prepare: (app) => CardServer(
      app,
      of: 'nermin',
      card: {
        ...emptyCardJson(contacts: [mehmetToCall]),
        'bloodType': '0+',
        'conditions': ['Tansiyon'],
        'birthDate': '1954-03-02',
        'waiting': true,
      },
    ),
  );
  shotScreen(
    'health',
    'other to read',
    HealthLinks.of('zeynep'),
    me: 'elif',
    looks: const [Look.tr],
    prepare: (app) {
      app.server.answer(
        'GET $familyPath',
        familyJson(me: 'elif', who: [...everybody, 'elif']),
      );
      CardServer(
        app,
        me: 'elif',
        of: 'zeynep',
        card: {
          ...fullCardJson(),
          'birthDate': '2010-05-20',
          'notes': 'Spreyim çantamın ön cebinde',
          'medicines': <Json>[],
        },
      );
    },
  );

  // What opens behind the lines.
  shotScreen(
    'health',
    'blood',
    Links.health,
    prepare: _mine,
    act: (tester, app) => _tap(tester, find.textContaining('Rh+')),
  );
  shotScreen(
    'health',
    'birth',
    Links.health,
    prepare: _mine,
    act: (tester, app) => _tap(tester, find.text(app.l10n.healthYears(n: 41))),
  );
  shotScreen(
    'health',
    'birth first',
    Links.health,
    looks: const [Look.tr],
    prepare: _empty,
    act: (tester, app) => _tap(tester, find.text(app.l10n.healthAddBirth)),
  );
  shotScreen(
    'health',
    'allergies',
    Links.health,
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: _mine,
    act: (tester, app) async {
      await _tap(tester, find.text('Arı sokması'));
      await tester.enterText(find.byType(TextField), 'Arı sokması\nPenisilin');
    },
  );
  shotScreen(
    'health',
    'note',
    Links.health,
    looks: const [Look.tr],
    prepare: _empty,
    act: (tester, app) => _tap(tester, find.text(app.l10n.healthAddNote)),
  );
  shotScreen(
    'health',
    'note offline',
    Links.health,
    looks: _short,
    prepare: _mine,
    act: (tester, app) async {
      await _tap(tester, find.text('Spreyim çantamın ön cebinde'));
      app.setOnline(false);
      await _tap(tester, find.text(app.l10n.coreSave));
    },
  );
  shotScreen(
    'health',
    'medicines',
    Links.health,
    looks: _short,
    prepare: _mine,
    act: (tester, app) => _tap(tester, find.textContaining('Antibiyotik')),
  );
  shotScreen(
    'health',
    'share',
    Links.health,
    prepare: _mine,
    act: (tester, app) => _tap(tester, find.byIcon(FbIcons.shareNetwork)),
  );
}
