import 'package:flutter/material.dart' show Text, TextField;
import 'package:flutter/services.dart';

import '../../support/app.dart';
import 'family_samples.dart';

/// The page of a person: what somebody may see and change about somebody else, and that
/// everything they may not is not even offered.
void main() {
  String patch(String id) => 'PATCH $familyPath/members/$id';

  Future<void> show(WidgetTester tester, TestApp app, String id) async {
    await app.open(tester, path: Links.person(id));
    await tester.settle();
  }

  Future<void> press(WidgetTester tester, String words) async {
    await tester.tap(find.text(words).last);
    await tester.settle();
  }

  Future<void> more(WidgetTester tester, TestApp app) async {
    await tester.tap(find.byTooltip(app.l10n.coreMore));
    await tester.settle();
  }

  List<String> choices(WidgetTester tester) => [
    for (final row in tester.widgetList<FbChoiceRow>(find.byType(FbChoiceRow)))
      '${row.title}${row.selected ? ' *' : ''}',
  ];

  testApp('an admin helps an older relative with everything', (
    tester,
    app,
  ) async {
    app.server.answer('GET ${contactsOf('nermin')}', listToJson(neighbours));
    await show(tester, app, 'nermin');
    expect(find.text('Aile büyüğü · Anneanne'), findsOneWidget);
    expect(find.text('+90 555 000 00 05'), findsOneWidget);
    expect(find.text('Yakınları'), findsOneWidget);
    expect(find.text('Acil durum kişileri'), findsOneWidget);
    expect(find.text('3'), findsOneWidget);
    // The sentence that makes it fair.
    expect(
      find.text('Bir şey değiştirirsen Nermin haber alır'),
      findsOneWidget,
    );
  });

  testApp('an app that is off is said plainly, and nothing about why', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(change: {'kemal': appOffJson()}),
    );
    await show(tester, app, 'kemal');
    expect(find.text('Fambrella telefonunda kapalı, 2 gündür'), findsOneWidget);
    expect(find.text(app.l10n.coreAppOffMeans), findsOneWidget);
    expect(find.textContaining('abonelik'), findsNothing);
    // The number is what still reaches him.
    expect(find.text('+90 555 000 00 06'), findsOneWidget);
  });

  testApp('a close contact whose app is off is none of the faces', (
    tester,
    app,
  ) async {
    List<String> faces() => [
      for (final stack in tester.widgetList<FbAvatarStack>(
        find.byType(FbAvatarStack),
      ))
        for (final person in stack.people) person.name,
    ];
    closeContactsOff(app, ['ayse', 'mehmet'], ['mehmet']);
    await show(tester, app, 'nermin');
    expect(faces(), ['Ayşe']);
    expect(find.text('Mehmet: Fambrella telefonunda kapalı'), findsOneWidget);

    closeContactsOff(app, ['kemal', 'mehmet'], ['kemal', 'mehmet']);
    app.server.emit('member.changed', {'memberId': 'nermin'});
    await tester.settle();
    expect(faces(), isEmpty);
    Color? colorOf(String words) =>
        tester.widget<Text>(find.text(words)).style!.color;
    final colors = tester.element(find.byType(FbRow).first).colors;
    expect(
      colorOf('Kemal ve Mehmet: Fambrella telefonlarında kapalı'),
      colors.warn,
    );
    expect(
      colorOf('Bu yüzden ailedeki diğer herkes haber alır'),
      colors.inkSoft,
      reason: 'the good news is no warning',
    );

    // With nobody left at all there is no good news.
    app.server
      ..answer(
        'GET $familyPath',
        familyJson(
          who: ['ayse', 'mehmet', 'nermin'],
          change: {
            for (final id in ['ayse', 'mehmet']) id: appOffJson(),
            'nermin': {
              'closeContactIds': ['mehmet'],
            },
          },
        ),
      )
      ..emit('member.changed', {'memberId': 'nermin'});
    await tester.settle();
    expect(
      colorOf('Mehmet: Fambrella telefonunda kapalı\nŞu an kimse haber almaz'),
      colors.warn,
    );
  });

  testApp('whoever stands in at an alarm has a face, and Ayşe is named', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(
        me: 'mehmet',
        change: {
          'ayse': appOffJson(),
          'nermin': {
            'closeContactIds': ['ayse'],
            'alarmContactIds': ['mehmet'],
          },
        },
      ),
    );
    await show(tester, app, 'nermin');
    final stack = tester.widget<FbAvatarStack>(find.byType(FbAvatarStack));
    expect([for (final person in stack.people) person.name], ['Mehmet']);
    expect(find.text('Ayşe: Fambrella telefonunda kapalı'), findsOneWidget);
    expect(find.textContaining('diğer herkes'), findsNothing);
  });

  testApp('what protects somebody stands in one order', (tester, app) async {
    List<String> rows() => [
      for (final row in tester.widgetList<FbRow>(find.byType(FbRow))) row.title,
    ];
    await show(tester, app, 'nermin');
    expect(rows().skip(3), [
      'Koruma durumu',
      'Güvenlik',
      if (FbBuild.health) ...['İlaçlar', 'Sağlık kartı'],
      'Büyük butonlu mod',
    ]);
    // My own are in the menu.
    await show(tester, app, 'ayse');
    expect(rows().skip(3), ['Büyük butonlu mod']);
  });

  testApp('where an SOS needs a licence too, the page does not promise one', (
    tester,
    app,
  ) async {
    app.server
      ..answer('GET /me', {
        'silentSosFrom': null,
        'user': userJson(),
        'memberships': [membershipJson()],
        'licence': licenceJson(state: 'active', alarmsWhenOff: false),
      })
      ..answer('GET $familyPath', familyJson(change: {'kemal': appOffJson()}));
    await show(tester, app, 'kemal');
    expect(find.text(app.l10n.coreAppOffMeansAll), findsOneWidget);
    expect(find.text(app.l10n.coreAppOffMeans), findsNothing);
  });

  testApp('an emergency comes before an app that is off', (tester, app) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(change: {'kemal': appOffJson(state: 'sos')}),
    );
    await show(tester, app, 'kemal');
    expect(find.text(app.l10n.coreAppOffMeans), findsNothing);
  });

  testApp('an adult decides about themselves', (tester, app) async {
    await show(tester, app, 'mehmet');
    expect(find.text('+90 555 000 00 02'), findsOneWidget);
    expect(find.text('Yakınları'), findsNothing);
    expect(find.text('Acil durum kişileri'), findsNothing);
    await more(tester, app);
    expect(find.text('Numarayı değiştir'), findsNothing);
  });

  testApp('a child sees the number and changes nothing', (tester, app) async {
    await show(tester, app, 'nermin');
    expect(find.text('+90 555 000 00 05'), findsOneWidget);
    expect(find.text('Yakınları'), findsNothing);
    expect(find.text('Acil durum kişileri'), findsNothing);
    expect(find.textContaining('haber alır'), findsNothing);
    await press(tester, 'Nermin');
    expect(find.byType(FbSheet), findsNothing);
    final dots = find.byTooltip(app.l10n.coreMore);
    if (dots.evaluate().isNotEmpty) await more(tester, app);
    expect(find.text('Yetkisi'), findsNothing);
    expect(find.text('Aileden çıkar'), findsNothing);
  }, me: 'zeynep');

  testApp('one tap calls', (tester, app) async {
    final opened = <Object?>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('plugins.flutter.io/url_launcher'),
      (call) async {
        opened.add((call.arguments as Map)['url']);
        return true;
      },
    );
    await show(tester, app, 'nermin');
    await press(tester, '+90 555 000 00 05');
    expect(opened, ['tel:+905550000005']);
  });

  testApp('name, place and colour go in one message', (tester, app) async {
    app.server.answer(patch('nermin'), memberJson('nermin'));
    await show(tester, app, 'nermin');
    await press(tester, 'Nermin');
    expect(find.text('Nermin nasıl görünsün?'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'Nermin Teyze');
    await tester.enterText(find.byType(TextField).last, '');
    await tester.tap(find.bySemanticsLabel('Turkuaz'));
    await tester.pump();
    await press(tester, 'Kaydet');
    expect(app.server.called(patch('nermin')).single.body, {
      'displayName': 'Nermin Teyze',
      'relation': null,
      'colorIndex': 6,
    });
    expect(find.byType(FbSheet), findsNothing);
  });

  testApp('a change that is none is not sent', (tester, app) async {
    await show(tester, app, 'nermin');
    await press(tester, 'Nermin');
    await press(tester, 'Kaydet');
    expect(find.byType(FbSheet), findsNothing);
    expect(app.server.called(patch('nermin')), isEmpty);
  });

  testApp('an admin can never make a child or an elder of an adult', (
    tester,
    app,
  ) async {
    app.server.answer(patch('mehmet'), memberJson('mehmet'));
    await show(tester, app, 'mehmet');
    await more(tester, app);
    await press(tester, 'Yetkisi');
    expect(choices(tester), [
      'Yönetici *',
      'Yetişkin',
      if (FbBuild.health) 'Bakıcı' else 'Yardımcı',
    ]);
    await press(tester, 'Yetişkin');
    expect(app.server.called(patch('mehmet')).single.body, {'role': 'adult'});
  });

  testApp('nobody changes the role of the founder', (tester, app) async {
    await show(tester, app, 'ayse');
    final dots = find.byTooltip(app.l10n.coreMore);
    if (dots.evaluate().isNotEmpty) await more(tester, app);
    expect(find.text('Yetkisi'), findsNothing);
    expect(find.text('Aileden çıkar'), findsNothing);
  }, me: 'mehmet');

  testApp(
    'an adult who becomes 13–17 is told that there is no way back alone',
    (tester, app) async {
      app.server
        ..answer(
          'GET $familyPath',
          familyJson(
            me: 'kemal',
            change: {
              'kemal': {'role': 'adult'},
            },
          ),
        )
        ..answer(patch('kemal'), memberJson('kemal'));
      await show(tester, app, 'kemal');
      await more(tester, app);
      await press(tester, 'Ailedeki yetkin');
      expect(choices(tester), ['Yetişkin *', 'Aile büyüğü', '13–17 yaş']);
      await press(tester, '13–17 yaş');
      expect(
        find.text('Geri dönmek için bir yöneticinin yardımı gerekir.'),
        findsOneWidget,
      );
      await press(tester, 'Vazgeç');
      expect(app.server.called(patch('kemal')), isEmpty);

      await more(tester, app);
      await press(tester, 'Ailedeki yetkin');
      await press(tester, '13–17 yaş');
      await press(tester, 'Değiştir');
      expect(app.server.called(patch('kemal')).single.body, {'role': 'child'});
    },
    me: 'kemal',
  );

  testApp('an elder goes back to adult alone, a child does not', (
    tester,
    app,
  ) async {
    app.server.answer(patch('nermin'), memberJson('nermin'));
    await show(tester, app, 'nermin');
    await more(tester, app);
    await press(tester, 'Ailedeki yetkin');
    expect(choices(tester), ['Yetişkin', 'Aile büyüğü *']);
    await press(tester, 'Yetişkin');
    expect(app.server.called(patch('nermin')).single.body, {'role': 'adult'});
  }, me: 'nermin');

  testApp('a child finds no way out of being one', (tester, app) async {
    await show(tester, app, 'zeynep');
    expect(find.byTooltip(app.l10n.coreMore), findsNothing);
  }, me: 'zeynep');

  testApp('removing somebody says what it means for their SOS', (
    tester,
    app,
  ) async {
    const gone = 'DELETE $familyPath/members/kemal';
    app.server.on(gone, (_) {
      app.server.answer(
        'GET $familyPath',
        familyJson(who: everybody.where((id) => id != 'kemal')),
      );
      // It has happened, but the phone does not hear of it.
      throw const LostAnswer();
    });
    await show(tester, app, 'kemal');
    await more(tester, app);
    await press(tester, 'Aileden çıkar');
    expect(
      find.textContaining('SOS’u artık buradaki kimseye ulaşmaz'),
      findsOneWidget,
    );
    await press(tester, 'Aileden çıkar');
    expect(app.path, Links.person('kemal'));

    app.server.on(gone, (_) => throw const FakeError(404, 'not_found'));
    await more(tester, app);
    await press(tester, 'Aileden çıkar');
    await press(tester, 'Aileden çıkar');
    expect(app.server.called(gone), hasLength(2));
    expect(app.path, isNot(Links.person('kemal')));
  });

  testApp('somebody who has left while I look is gone', (tester, app) async {
    await show(tester, app, 'kemal');
    app.server
      ..answer(
        'GET $familyPath',
        familyJson(who: everybody.where((id) => id != 'kemal')),
      )
      ..emit('member.changed', {'memberId': 'kemal'});
    await tester.settle();
    expect(find.text('Bu kişi artık Fambrella ailende değil'), findsOneWidget);
    expect(find.byTooltip(app.l10n.coreMore), findsNothing);
  });

  group('emergency contacts', () {
    final page = '${Links.person('nermin')}/contacts';
    final get = 'GET ${contactsOf('nermin')}';
    final put = 'PUT ${contactsOf('nermin')}';

    List<String> names(WidgetTester tester) => [
      for (final row in tester.widgetList<FbRow>(find.byType(FbRow))) row.title,
    ];

    testApp('stand with relation and number', (tester, app) async {
      app.server.answer(get, listToJson(neighbours));
      await app.open(tester, path: page);
      await tester.settle();
      expect(names(tester), ['Nurten', 'Tarık', 'Selma']);
      expect(find.text('Komşu · +90 555 000 00 08'), findsOneWidget);
      expect(find.text('+90 555 000 00 07'), findsOneWidget);
    });

    testApp('holding a row moves it, and a lost change jumps back', (
      tester,
      app,
    ) async {
      app.server
        ..answer(get, listToJson(neighbours))
        ..on(put, (request) {
          app.server.answer(get, request.body);
          return request.body;
        });
      await app.open(tester, path: page);
      await tester.settle();

      Future<void> drag(String name, double by) async {
        final finger = await tester.startGesture(
          tester.getCenter(find.text(name)),
        );
        await tester.pump(const Duration(milliseconds: 700));
        for (var i = 0; i < 10; i++) {
          await finger.moveBy(Offset(0, by / 10));
          await tester.pump(const Duration(milliseconds: 20));
        }
        await finger.up();
        await tester.pumpAndSettle();
        await tester.settle();
      }

      await drag('Selma', -200);
      expect(names(tester), ['Selma', 'Nurten', 'Tarık']);
      final sent = (app.server.called(put).single.body! as Json).list(
        'items',
        (item) => item.str('id'),
      );
      expect(sent, ['selma', 'nurten', 'tarik']);

      app.server.on(put, (_) => throw const FakeError(500, 'internal'));
      await drag('Selma', 200);
      expect(names(tester), ['Selma', 'Nurten', 'Tarık']);
    });

    testApp('nobody yet: what they are for, and one button', (
      tester,
      app,
    ) async {
      app.server.answer(get, listToJson(const []));
      await app.open(tester, path: page);
      await tester.settle();
      expect(find.text('Ailenden olmayan biri de bilsin'), findsOneWidget);
      await press(tester, 'Kişi ekle');
      expect(find.byType(FbSheet), findsOneWidget);
    });

    testApp('without internet the page says so and offers nothing', (
      tester,
      app,
    ) async {
      await app.open(tester);
      await tester.settle();
      app.setOnline(false);
      app.router.go(page);
      await tester.settle();
      expect(find.text('Kişi ekle'), findsNothing);
      expect(find.text(app.l10n.coreRetry), findsOneWidget);
    });
  });
}
