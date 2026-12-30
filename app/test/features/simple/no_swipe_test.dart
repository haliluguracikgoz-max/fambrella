import 'package:flutter/material.dart' show Size;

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
}
