import 'dart:async';

import 'package:fake_async/fake_async.dart';
import 'package:flutter/material.dart' show Locale, Navigator, TextField;

import '../support/app.dart';

/// Whoever is called when something happens to Nermin, Ayşe's mother.
void main() {
  const contacts = '$familyPath/members/nermin/emergency-contacts';

  Json contactJson(String id, {required String name, String? relation}) => {
    'id': id,
    'name': name,
    'phone': '+905550000009',
    'relation': relation,
  };

  /// What the server keeps, changed by a PUT like the real one does it.
  List<Json> serve(TestApp app, [List<Json> first = const []]) {
    final kept = [...first];
    app.server
      ..on('GET $contacts', (_) => listToJson(kept))
      ..on('PUT $contacts', (request) {
        final items = (request.body! as Json).list('items', (item) => item);
        kept
          ..clear()
          ..addAll(items);
        return listToJson(kept);
      });
    return kept;
  }

  Future<void> show(
    WidgetTester tester,
    TestApp app, {
    EmergencyContact? contact,
    bool explains = false,
  }) async {
    unawaited(
      showEmergencyContactSheet(
        tester.element(find.byType(Navigator).last),
        'nermin',
        contact: contact,
        explains: explains,
      ),
    );
    await tester.settle();
  }

  Finder field(String name) => find.descendant(
    of: find.byWidgetPredicate(
      (widget) => widget is FbTextField && widget.spokenLabel == name,
    ),
    matching: find.byType(TextField),
  );

  testApp('the neighbour is added with a number as one says it at home', (
    tester,
    app,
  ) async {
    final kept = serve(app, [contactJson('doctor', name: 'Dr. Kaya')]);
    await app.open(tester);
    await show(tester, app);
    expect(find.textContaining(app.l10n.contactTellThem), findsOneWidget);

    await tester.enterText(field(app.l10n.contactName), ' Hatice ');
    await tester.enterText(field(app.l10n.phoneLabel), '0555 000 00 08');
    await tester.enterText(field(app.l10n.contactRelation), 'Komşu');
    await tester.pump();
    // What will be dialled stands below the field before anything is sent.
    expect(find.textContaining('+90 555 000 00 08'), findsOneWidget);
    // Nobody writes to her before an SOS does.
    expect(
      find.textContaining(app.l10n.contactTell(name: 'Hatice')),
      findsOneWidget,
    );

    await tester.tap(find.text(app.l10n.contactAdd));
    await tester.settle();
    expect(find.text(app.l10n.contactNew), findsNothing);
    expect(kept.map((contact) => contact['name']), ['Dr. Kaya', 'Hatice']);
    expect(kept.last, containsPair('phone', '+905550000008'));
    expect(kept.last, containsPair('relation', 'Komşu'));
  });

  testApp('112 is no person: one sentence, and nothing is sent', (
    tester,
    app,
  ) async {
    serve(app);
    await app.open(tester);
    await show(tester, app);
    await tester.enterText(field(app.l10n.contactName), 'Ambulans');
    await tester.enterText(field(app.l10n.phoneLabel), '112');
    await tester.pump();
    expect(find.text(app.l10n.phoneShort), findsNothing);
    await tester.tap(find.text(app.l10n.contactAdd));
    await tester.settle();
    expect(find.text(app.l10n.phoneShort), findsOneWidget);
    expect(app.server.called('PUT $contacts'), isEmpty);

    // Whoever goes on typing is not told again and again.
    await tester.enterText(field(app.l10n.phoneLabel), '1122');
    await tester.pump();
    expect(find.text(app.l10n.phoneShort), findsNothing);
  });

  testApp('a number that looks odd is said to be odd, and saved if meant', (
    tester,
    app,
  ) async {
    final kept = serve(app);
    await app.open(tester);
    await show(tester, app);
    await tester.enterText(field(app.l10n.contactName), 'Hatice');
    await tester.enterText(field(app.l10n.phoneLabel), '0555 000 00 0');
    await tester.pump();
    // Half a number is not wrong while somebody types.
    expect(find.text('+90 555 000 000'), findsOneWidget);

    await tester.tap(find.text(app.l10n.contactAdd));
    await tester.settle();
    expect(
      find.text(app.l10n.phoneCheck(number: '+90 555 000 000')),
      findsOneWidget,
    );
    expect(kept, isEmpty);
    await tester.tap(find.text(app.l10n.contactAdd));
    await tester.settle();
    expect(kept.single, containsPair('phone', '+90555000000'));
  });

  testApp('without internet everything typed stays, and works afterwards', (
    tester,
    app,
  ) async {
    final kept = serve(app);
    await app.open(tester);
    await show(tester, app);
    await tester.enterText(field(app.l10n.contactName), 'Hatice');
    await tester.enterText(field(app.l10n.phoneLabel), '0555 000 00 08');
    await tester.pump();
    app.setOnline(false);
    await tester.tap(find.text(app.l10n.contactAdd));
    await tester.settle();
    expect(find.text(const ApiError.offline().text(app.l10n)), findsOneWidget);
    expect(find.text('Hatice'), findsOneWidget);

    app.setOnline(true);
    await tester.tap(find.text(app.l10n.contactAdd));
    await tester.settle();
    expect(kept, hasLength(1));
    expect(find.text(app.l10n.contactNew), findsNothing);
  });

  testApp('somebody added on another phone meanwhile is not lost', (
    tester,
    app,
  ) async {
    final doctor = contactJson('doctor', name: 'Dr. Kaya');
    final kept = serve(app, [doctor]);
    await app.open(tester);
    await show(tester, app, contact: EmergencyContact.fromJson(doctor));
    expect(find.text('+90 555 000 00 09'), findsOneWidget);

    kept.add(contactJson('hatice', name: 'Hatice', relation: 'Komşu'));
    await tester.enterText(field(app.l10n.contactRelation), 'Doktor');
    await tester.pump();
    await tester.tap(find.text(app.l10n.coreSave));
    await tester.settle();
    expect(kept.map((contact) => contact['name']), ['Dr. Kaya', 'Hatice']);
    expect(kept.first, containsPair('relation', 'Doktor'));
  });

  testApp('says what they are for where the page behind does not', (
    tester,
    app,
  ) async {
    serve(app);
    await app.open(tester);
    await show(tester, app);
    expect(find.textContaining(app.l10n.contactWhat), findsNothing);
    Navigator.of(tester.element(find.byType(FbSheet))).pop();
    await tester.settle();
    await show(tester, app, explains: true);
    expect(find.textContaining(app.l10n.contactWhat), findsOneWidget);
  });

  testApp('nobody is promised an SMS that a land line or 112 cannot get', (
    tester,
    app,
  ) async {
    serve(app);
    await app.open(tester);
    await show(tester, app, explains: true);
    final promise = find.textContaining(app.l10n.contactWhat);
    await tester.enterText(field(app.l10n.contactName), 'Dr. Kaya');
    await tester.enterText(field(app.l10n.phoneLabel), '0212 000 00 01');
    await tester.pump();
    expect(promise, findsNothing);
    expect(find.text(app.l10n.contactTell(name: 'Dr. Kaya')), findsOneWidget);
    await tester.enterText(field(app.l10n.phoneLabel), '0555 000 00 01');
    await tester.pump();
    expect(promise, findsOneWidget);

    await tester.enterText(field(app.l10n.phoneLabel), '112');
    await tester.pump();
    await tester.tap(find.text(app.l10n.contactAdd));
    await tester.settle();
    expect(find.text(app.l10n.phoneShort), findsOneWidget);
    expect(promise, findsNothing);
  });

  testApp('taking somebody off the list asks once', (tester, app) async {
    final doctor = contactJson('doctor', name: 'Dr. Kaya');
    final kept = serve(app, [doctor]);
    await app.open(tester);
    await show(tester, app, contact: EmergencyContact.fromJson(doctor));
    // Dr. Kaya knows it by now.
    expect(find.textContaining(app.l10n.contactTellThem), findsNothing);

    await tester.tap(find.text(app.l10n.contactRemove));
    await tester.settle();
    expect(
      find.text(app.l10n.contactRemoveAsk(name: 'Dr. Kaya')),
      findsOneWidget,
    );
    await tester.tap(find.text(app.l10n.coreCancel));
    await tester.settle();
    expect(kept, hasLength(1));

    await tester.tap(find.text(app.l10n.contactRemove));
    await tester.settle();
    await tester.tap(find.text(app.l10n.contactRemove).last);
    await tester.settle();
    expect(kept, isEmpty);
    expect(find.byType(FbSheet), findsNothing);
  });

  /// The code in front of what somebody types for [member].
  String? codeOf(FakeAsync time, TestApp app, String member) {
    final watched = app.container.listen(phoneCodeProvider(member), (_, _) {});
    time.elapse(const Duration(seconds: 1));
    return watched.read();
  }

  testData('numbers without a code belong to where the person lives', (
    time,
    app,
  ) {
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'nermin': {'phone': '+4915123456789'},
          'kemal': {'phone': null},
        },
      ),
    );
    expect(codeOf(time, app, 'nermin'), '49');
    // Nobody knows his number, so mine decides.
    expect(codeOf(time, app, 'kemal'), '90');
  });

  testData('without any number in the family the phone decides', (time, app) {
    final platform = TestWidgetsFlutterBinding.instance.platformDispatcher
      ..localeTestValue = const Locale('fr', 'BE');
    addTearDown(platform.clearLocaleTestValue);
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          for (final id in ['ayse', 'mehmet', 'zeynep', 'can', 'nermin'])
            id: {'phone': null},
          'kemal': {'phone': null},
          'elif': {'phone': null},
        },
      ),
    );
    expect(codeOf(time, app, 'nermin'), '32');
  });

  shotGroup('contacts');

  Future<void> fill(
    WidgetTester tester,
    TestApp app, {
    required String name,
    required String phone,
    String relation = '',
  }) async {
    await tester.enterText(field(app.l10n.contactName), name);
    await tester.enterText(field(app.l10n.phoneLabel), phone);
    await tester.enterText(field(app.l10n.contactRelation), relation);
  }

  shotScreen(
    'contacts',
    'new',
    Links.home,
    prepare: serve,
    act: (tester, app) async {
      await show(tester, app, explains: true);
      await fill(tester, app, name: 'Hatice', phone: '0555 000 00 08');
    },
  );
  shotScreen(
    'contacts',
    'land line',
    Links.home,
    looks: const [Look.tr, Look.en, Look.ar],
    prepare: serve,
    act: (tester, app) async {
      await show(tester, app, explains: true);
      await fill(
        tester,
        app,
        name: 'Dr. Kaya',
        phone: '0212 000 00 01',
        relation: app.look == Look.tr ? 'Doktor' : 'Doctor',
      );
    },
  );
  shotScreen(
    'contacts',
    'short number',
    Links.home,
    looks: const [Look.tr, Look.trDark, Look.trHuge],
    prepare: serve,
    act: (tester, app) async {
      await show(tester, app, explains: true);
      await fill(tester, app, name: 'Ambulans', phone: '112');
      await tester.pump();
      await tester.tap(find.text(app.l10n.contactAdd));
    },
  );
  shotScreen(
    'contacts',
    'change without internet',
    Links.home,
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: serve,
    act: (tester, app) async {
      await show(
        tester,
        app,
        contact: EmergencyContact.fromJson(
          contactJson('hatice', name: 'Hatice', relation: 'Komşu'),
        ),
      );
      app.setOnline(false);
      await tester.tap(find.text(app.l10n.coreSave));
    },
  );
  shotScreen(
    'contacts',
    'remove',
    Links.home,
    looks: const [Look.tr, Look.en],
    prepare: serve,
    act: (tester, app) async {
      await show(
        tester,
        app,
        contact: EmergencyContact.fromJson(
          contactJson('hatice', name: 'Hatice', relation: 'Komşu'),
        ),
      );
      await tester.tap(find.text(app.l10n.contactRemove));
    },
  );
}
