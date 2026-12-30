import 'package:fambrella/features/simple/ui/big_scroll.dart';
import 'package:flutter/material.dart';

import '../meds/meds_samples.dart';
import 'big_chat_samples.dart';

/// Whoever needs the largest text often cannot swipe. Everything is reached by tapping:
/// "Devamı" goes on, "Geri" goes back.
void main() {
  Future<void> tap(WidgetTester tester, String words) async {
    for (var i = 0; i < 12; i++) {
      final target = find.text(words).hitTestable();
      if (target.evaluate().isNotEmpty) {
        await tester.tap(target.last);
        await tester.settle();
        return;
      }
      await tester.tap(find.text('Devamı'));
      await tester.settle();
    }
    fail('"$words" is not reached by tapping');
  }

  for (final size in const [Size(360, 640), Size(360, 800)]) {
    testApp(
      'through every tile and back on $size',
      me: 'nermin',
      look: Look.trHuge.copyWith(size: size),
      (tester, app) async {
        final chat = NerminsChat(
          app,
          ayse: [
            for (var i = 0; i < 5; i++)
              fromAyse(
                'a$i',
                'Akşama hep beraber geliyoruz, bir şey lazım mı?',
                at: at(8, i),
                isRead: false,
              ),
          ],
        );
        MedsServer(app, [
          for (final (id, name) in const [
            ('drops', 'Göz damlası'),
            ('heart', 'Kalp ilacı'),
            ('bone', 'Kemik ilacı'),
          ])
            medJson(id, of: 'nermin', name: name, times: ['09:30']),
        ]);
        await app.open(tester, path: Links.simple);
        await tester.settle();

        await tap(tester, 'İyiyim');
        expect(app.server.called(sayOk), hasLength(1));

        await tap(tester, 'Ara');
        await tap(tester, 'Kemal');
        expect(chat.phone.dialled, hasLength(1));
        await tap(tester, 'Geri');

        await tap(tester, 'Mesajlar');
        await tap(tester, 'Kişi seç');
        await tap(tester, 'Kemal');
        expect(app.path, bigChat(withNermin('kemal')));
        await tap(tester, 'Yanıt seç');
        await tap(tester, 'Seni arayacağım');
        expect(chat.sentTo(withNermin('kemal')), hasLength(1));
        await tap(tester, 'Tamam');
        await tap(tester, 'Geri');
        expect(app.path, Links.simple);

        await tap(tester, 'İlaçlarım');
        // The last of three is seen before anybody says that they took all of them.
        while (find.text('Devamı').evaluate().isNotEmpty) {
          await tap(tester, 'Devamı');
        }
        expect(find.text('Kemik ilacı').hitTestable(), findsOne);
        await tap(tester, 'Aldım');
        await tap(tester, 'Tamam');
        expect(app.path, Links.simple);

        await tap(tester, 'Yardım iste');
        await tap(tester, 'Vazgeç');
        expect(app.path, Links.simple);
        expect(app.phone.alert.calls, isEmpty);
      },
    );
  }

  ScrollPosition position(WidgetTester tester) =>
      tester.state<ScrollableState>(find.byType(Scrollable).first).position;

  // "Back to the top" takes more room than "More", in some languages two lines. It must
  // not push away the end that was just reached.
  for (final language in FbLanguage.values) {
    for (final scale in const [1.0, 1.3, 2.0, 3.0]) {
      testApp(
        'the end is reached and stays, ${language.code} x$scale',
        me: 'nermin',
        look: Look(language: language, textScale: scale),
        (tester, app) async {
          bigButtons(app, more: sixMore());
          await app.open(tester, path: '/simple/call');
          await tester.settle();
          final more = find.text(app.l10n.simpleMore);
          final height = position(tester).maxScrollExtent;
          for (var i = 0; i < 30 && more.evaluate().isNotEmpty; i++) {
            await tester.tap(more);
            await tester.settle();
          }
          for (var i = 0; i < 3; i++) {
            expect(more, findsNothing);
            expect(find.text(app.l10n.simpleTop).hitTestable(), findsOne);
            expect(position(tester).extentAfter, 0);
            expect(position(tester).maxScrollExtent, height);
            await tester.pump();
          }
          await tester.tap(find.text(app.l10n.simpleTop));
          await tester.settle();
          expect(position(tester).pixels, 0);
          expect(more, findsOne);
        },
      );
    }
  }

  testWidgets('of a tile that is longer than the page nothing is skipped', (
    tester,
  ) async {
    await pumpFb(
      tester,
      (_) => const Scaffold(
        body: BigTiles([
          SizedBox(height: 200, child: Text('short')),
          SizedBox(height: 2000, child: Text('long')),
          SizedBox(height: 900, child: Text('last')),
        ]),
      ),
    );
    await tester.settle();
    final way = find.text('Devamı');
    final seen = tester.getTopLeft(way).dy;
    var steps = 0;
    while (way.evaluate().isNotEmpty) {
      final before = position(tester).pixels;
      await tester.tap(way);
      await tester.settle();
      final step = position(tester).pixels - before;
      expect(step, inExclusiveRange(0, seen));
      expect(++steps, lessThan(12));
    }
    expect(position(tester).extentAfter, 0);
  });
}
