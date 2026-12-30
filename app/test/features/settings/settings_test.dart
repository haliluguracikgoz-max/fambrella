import 'package:clock/clock.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/core/theme/theme_controller.dart';
import 'package:fambrella/domain/session/legal.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../support/app.dart';
import 'settings_samples.dart';

void main() {
  /// Reads what is saved on the phone, as the next start of the app does.
  T afterRestart<T>(TestApp app, ProviderListenable<T> provider) {
    final next = ProviderContainer(
      overrides: [
        settingsStoreProvider.overrideWithValue(app.settings),
        fbCoreProvider.overrideWithValue(app.phone.core),
      ],
    );
    addTearDown(next.dispose);
    return next.read(provider);
  }

  group('language and appearance', () {
    testApp('another language is there at once, everywhere, and stays', (
      tester,
      app,
    ) async {
      keepMe(app);
      await app.open(tester, path: Links.settings);
      await tester.settle();
      await tester.tap(find.text('Dil'));
      await tester.settle();
      // Each in its own name.
      for (final name in ['Türkçe', 'English', 'Deutsch', 'العربية']) {
        expect(find.text(name), findsWidgets, reason: name);
      }
      await tester.tap(find.text('English'));
      await tester.settle();

      expect(find.text('Settings'), findsWidgets);
      expect(find.text('Language'), findsOneWidget);
      expect(app.phone.core.calls, contains('setLanguage en'));
      expect(app.server.called('PATCH /me').single.body, {'lang': 'en'});
      expect(afterRestart(app, languageProvider), FbLanguage.en);
    });

    testApp('Arabic turns the page around', (tester, app) async {
      keepMe(app);
      await app.open(tester, path: Links.settings);
      await tester.settle();
      await tester.tap(find.text('Dil'));
      await tester.settle();
      await tester.tap(find.text('العربية'));
      await tester.settle();
      final icon = tester.getCenter(find.byIcon(FbIcons.globe));
      expect(icon.dx, greaterThan(300));
    });

    testApp('without internet the language changes all the same', (
      tester,
      app,
    ) async {
      await app.open(tester, path: Links.settings);
      await tester.settle();
      app.setOnline(false);
      await tester.tap(find.text('Dil'));
      await tester.settle();
      await tester.tap(find.text('English'));
      await tester.settle();
      expect(find.text('Settings'), findsWidgets);
      expect(app.phone.core.language, 'en');
    });

    testApp('dark is there at once and stays', (tester, app) async {
      await app.open(tester, path: Links.settings);
      await tester.settle();
      Color ground() =>
          tester.widget<Scaffold>(find.byType(Scaffold).last).backgroundColor!;
      expect(ground(), FbColors.light.ground);
      expect(find.text('Telefonla aynı'), findsOneWidget);

      await tester.tap(find.text('Görünüm'));
      await tester.settle();
      await tester.tap(find.text('Koyu'));
      await tester.settle();
      expect(ground(), FbColors.dark.ground);
      expect(find.text('Koyu'), findsOneWidget);
      expect(afterRestart(app, themeModeProvider), ThemeMode.dark);
    });
  });

  group('for somebody without a family', () {
    testApp('the settings open, without what needs a family', (
      tester,
      app,
    ) async {
      withoutFamily(app);
      await app.open(tester, path: Links.settings);
      await tester.settle();
      expect(app.path, Links.settings);
      expect(find.text('Dil'), findsOneWidget);
      expect(find.text('Bildirimler'), findsNothing);
      expect(find.textContaining('example.com'), findsOneWidget);
      // There is no menu either.
      await tester.tap(find.text('Yardım'));
      await tester.settle();
      expect(app.path, '/settings/help');
    });

    testApp('signing out works there too', (tester, app) async {
      withoutFamily(app);
      await app.open(tester, path: Links.settings);
      await tester.settle();
      await tester.tap(find.text('Ayşe'));
      await tester.settle();
      await tester.tap(find.text('Bu telefondan çıkış yap'));
      await tester.settle();
      await tester.tap(find.widgetWithText(FbButton, 'Çıkış yap'));
      await tester.settle();
      expect(app.path, Links.welcome);
    });
  });

  group('myself', () {
    testApp('a new name is saved and shown', (tester, app) async {
      keepMe(app);
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.textContaining('Ayşe', findRichText: true));
      await tester.settle();
      expect(find.text('Ailen sana ne diyor?'), findsOneWidget);
      await tester.enterText(find.byType(TextField), '  Ayşegül ');
      await tester.tap(find.text('Kaydet'));
      await tester.settle();
      expect(app.server.called('PATCH /me').single.body, {
        'displayName': 'Ayşegül',
      });
      expect(find.byType(TextField), findsNothing);
      expect(
        find.textContaining('Ayşegül', findRichText: true),
        findsOneWidget,
      );
    });

    testApp('without internet it says so and keeps what was typed', (
      tester,
      app,
    ) async {
      keepMe(app);
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.textContaining('Ayşe', findRichText: true));
      await tester.settle();
      app.setOnline(false);
      await tester.enterText(find.byType(TextField), 'Ayşegül');
      await tester.tap(find.text('Kaydet'));
      await tester.settle();
      expect(find.text('İnternet bağlantısı yok'), findsOneWidget);
      expect(find.text('Ayşegül'), findsOneWidget);

      app.setOnline(true);
      await tester.tap(find.text('Kaydet'));
      await tester.settle();
      expect(find.byType(TextField), findsNothing);
      expect(app.read(userProvider)?.displayName, 'Ayşegül');
    });

    testApp('my number is typed as at home and kept for everywhere', (
      tester,
      app,
    ) async {
      keepMe(app);
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.text('+90 555 000 00 01'));
      await tester.settle();
      await tester.enterText(find.byType(TextField), '0555 000 00 09');
      await tester.pump();
      // What will be dialled stands below before it is saved.
      expect(find.text('+90 555 000 00 09'), findsOneWidget);
      await tester.tap(find.text('Kaydet'));
      await tester.settle();
      expect(app.server.called('PATCH /me').single.body, {
        'phone': '+905550000009',
      });
      expect(find.byType(FbSheet), findsNothing);
      expect(find.text('+90 555 000 00 09'), findsOneWidget);
    });

    testApp('an odd number is asked about once, half a one is refused', (
      tester,
      app,
    ) async {
      keepMe(app);
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.text('+90 555 000 00 01'));
      await tester.settle();
      await tester.enterText(find.byType(TextField), '112');
      await tester.tap(find.text('Kaydet'));
      await tester.settle();
      expect(find.textContaining('kısa bir servis numarası'), findsOneWidget);
      expect(app.server.called('PATCH /me'), isEmpty);

      await tester.enterText(find.byType(TextField), '0555 000 00');
      await tester.tap(find.text('Kaydet'));
      await tester.settle();
      expect(find.textContaining('rakamlara bir daha bak'), findsOneWidget);
      expect(app.server.called('PATCH /me'), isEmpty);
      await tester.tap(find.text('Kaydet'));
      await tester.settle();
      expect(app.server.called('PATCH /me').single.body, {
        'phone': '+9055500000',
      });
    });

    testApp('an empty field takes the number away', (tester, app) async {
      keepMe(app);
      app.server.answer(
        'GET $familyPath',
        familyJson(
          change: {
            'ayse': {'phone': null},
          },
        ),
      );
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.text('+90 555 000 00 01'));
      await tester.settle();
      await tester.enterText(find.byType(TextField), '');
      await tester.pump();
      await tester.tap(find.text('Kaydet'));
      await tester.settle();
      expect(app.server.called('PATCH /me').single.body, {'phone': null});
      expect(find.text('Telefon numaranı ekle'), findsOneWidget);

      // Nothing to save as long as nothing is there.
      await tester.tap(find.text('Telefon numaranı ekle'));
      await tester.settle();
      final button = tester.widget<FbButton>(
        find.widgetWithText(FbButton, 'Kaydet'),
      );
      expect(button.onPressed, isNull);
    });

    testApp('without internet the number stays in the field', (
      tester,
      app,
    ) async {
      keepMe(app);
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.text('+90 555 000 00 01'));
      await tester.settle();
      app.setOnline(false);
      await tester.enterText(find.byType(TextField), '+90 555 000 00 09');
      await tester.tap(find.text('Kaydet'));
      await tester.settle();
      expect(find.text('İnternet bağlantısı yok'), findsOneWidget);
      expect(find.byType(FbSheet), findsOneWidget);
    });

    testApp('the face opens the ways to a photo', (tester, app) async {
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.byType(FbAvatar));
      await tester.settle();
      expect(find.text('Fotoğraf çek'), findsOneWidget);
      expect(find.text('Galeriden seç'), findsOneWidget);
    });

    testApp('an empty name cannot be saved', (tester, app) async {
      keepMe(app);
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.textContaining('Ayşe', findRichText: true));
      await tester.settle();
      await tester.enterText(find.byType(TextField), '   ');
      await tester.pump();
      final button = tester.widget<FbButton>(
        find.widgetWithText(FbButton, 'Kaydet'),
      );
      expect(button.onPressed, isNull);
    });

    testApp('signing out forgets everything, also without internet', (
      tester,
      app,
    ) async {
      await app.settings.set('user.sample', 'x');
      await app.sharing.share(Uint8List(1), name: 'x', mimeType: 'x');
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      app.setOnline(false);
      await tester.tap(find.text('Bu telefondan çıkış yap'));
      await tester.settle();
      expect(
        find.text('SOS, siren, konum ve hatırlatmalar bu telefonda durur.'),
        findsOneWidget,
      );
      await tester.tap(find.widgetWithText(FbButton, 'Çıkış yap'));
      await tester.settle();
      expect(app.path, Links.welcome);
      expect(app.phone.core.calls, contains('clear'));
      expect(app.settings['user.sample'], isNull);
      expect(app.sharing.shared, isEmpty);
      expect(app.read(sessionProvider), isA<SignedOut>());
    });

    SosProgress running(SosKind kind) => SosProgress(
      id: 'sos-1',
      kind: kind,
      stage: SosStage.sent,
      startedAt: clock.now(),
    );

    testApp('an SOS of my own goes on, and is ended first', (
      tester,
      app,
    ) async {
      app.phone.alert.setSos(running(SosKind.sos));
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.text('Bu telefondan çıkış yap'));
      await tester.settle();
      expect(find.text('SOS’un hâlâ açık'), findsOneWidget);
      await tester.tap(find.text('SOS’a git'));
      await tester.settle();
      expect(app.path, Links.sos('sos-1'));
      expect(app.read(sessionProvider), isA<SignedIn>());
    });

    testApp('signing out during my own SOS stays possible', (
      tester,
      app,
    ) async {
      app.phone.alert.setSos(running(SosKind.sos));
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.text('Bu telefondan çıkış yap'));
      await tester.settle();
      await tester.tap(find.widgetWithText(FbButton, 'Çıkış yap'));
      await tester.settle();
      expect(app.read(sessionProvider), isA<SignedOut>());
    });

    testApp('nothing tells that a silent SOS is running', (tester, app) async {
      List<String> words() => [
        for (final text in tester.widgetList<Text>(find.byType(Text)))
          text.data ?? text.textSpan!.toPlainText(),
      ];
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      await tester.tap(find.text('Bu telefondan çıkış yap'));
      await tester.settle();
      final onAnyOtherDay = words();
      await tester.tap(find.text('Vazgeç'));
      await tester.settle();

      app.phone.alert.setSos(running(SosKind.silent));
      await tester.settle();
      await tester.tap(find.text('Bu telefondan çıkış yap'));
      await tester.settle();
      expect(words(), onAnyOtherDay);
      expect(find.textContaining('SOS’un'), findsNothing);
    });

    testApp('says what would be lost', (tester, app) async {
      await app.open(tester, path: '/settings/me');
      await tester.settle();
      app.setOnline(false);
      final outbox = app.read(outboxProvider);
      for (final id in ['a', 'b']) {
        await app.wait(
          tester,
          outbox.add(queue: 'x', method: 'POST', path: '/x', id: id),
        );
      }
      await tester.tap(find.text('Bu telefondan çıkış yap'));
      await tester.settle();
      expect(
        find.textContaining('Henüz gönderilmemiş 2 değişiklik kaybolur.'),
        findsOneWidget,
      );
      await tester.tap(find.text('Vazgeç'));
      await tester.settle();
      expect(app.path, '/settings/me');
      expect(app.read(sessionProvider), isA<SignedIn>());
    });
  });

  group('what I want to hear about', () {
    const path = '/settings/notifications';
    const put = 'PUT $notifyPath';
    bool isOn(WidgetTester tester, String title) => tester
        .widget<FbSwitchRow>(find.widgetWithText(FbSwitchRow, title))
        .value;

    testApp('says what always comes and offers the rest', (tester, app) async {
      keepNotify(app, off: {'lists'});
      await app.open(tester, path: path);
      await tester.settle();
      expect(find.textContaining('her zaman gelir.'), findsOneWidget);
      expect(find.byType(FbSwitchRow), findsNWidgets(FbBuild.health ? 8 : 6));
      expect(isOn(tester, 'Listeler'), isFalse);
      expect(isOn(tester, 'Mesajlar'), isTrue);
      expect(
        find.text('İlaçlar'),
        FbBuild.health ? findsOneWidget : findsNothing,
      );
      // Medicines and calendar: these ring on the phone itself.
      expect(
        find.text('Kendi hatırlatmaların her zaman gelir'),
        findsNWidgets(FbBuild.health ? 2 : 1),
      );
    });

    testApp('without internet a switch moves at once and is sent later', (
      tester,
      app,
    ) async {
      keepNotify(app);
      await app.open(tester, path: path);
      await tester.settle();
      app.setOnline(false);
      await tester.tap(find.text('Listeler'));
      await tester.settle();
      expect(isOn(tester, 'Listeler'), isFalse);
      expect(app.server.called(put), isEmpty);

      app.setOnline(true);
      await tester.settle();
      // Only what was changed: the tablet may have changed something else.
      expect(app.server.called(put).single.body, {'lists': false});
      expect(isOn(tester, 'Listeler'), isFalse);
    });

    testApp('a no of the server takes the switch back and says why', (
      tester,
      app,
    ) async {
      keepNotify(app);
      app.server.on(
        put,
        (_) => throw const FakeError(403, 'forbidden', message: 'Olmaz.'),
      );
      await app.open(tester, path: path);
      await tester.settle();
      await tester.tap(find.text('Mesajlar'));
      await tester.settle();
      expect(isOn(tester, 'Mesajlar'), isTrue);
      expect(find.text('Olmaz.'), findsOneWidget);
      expect(app.read(outboxProvider).items, isEmpty);
    });

    testApp('says when the phone shows nothing at all', (tester, app) async {
      keepNotify(app);
      app.phone.core.guards[Guard.notifications] = GuardState.missing;
      await app.open(tester, path: path);
      await tester.settle();
      const words = 'Bu telefon bildirimleri göstermiyor';
      expect(find.text(words), findsOneWidget);
      await tester.tap(find.text('Bildirimlere izin ver'));
      await tester.settle();
      expect(app.phone.core.calls, contains('fix notifications'));
      expect(find.text(words), findsNothing);
    });
  });

  group('help', () {
    late List<Uri> opened;
    late List<LegalPage> pages;
    TestApp watchLinks(TestApp app, {bool hasMail = true}) {
      opened = [];
      pages = [];
      app.replace
        ..add(
          openOutsideProvider.overrideWithValue((uri) async {
            opened.add(uri);
            return hasMail;
          }),
        )
        ..add(
          openLegalPageProvider.overrideWithValue((page) async {
            pages.add(page);
          }),
        );
      return app;
    }

    testApp('a mail to us tells the versions and nothing about the person', (
      tester,
      app,
    ) async {
      watchLinks(app);
      await app.open(tester, path: '/settings/help');
      await tester.settle();
      await tester.tap(find.text('Bize yaz'));
      await tester.settle();
      final mail = opened.single;
      expect(mail.scheme, 'mailto');
      expect(mail.path, 'support@fambrella.online');
      final text = Uri.decodeComponent(mail.query);
      expect(text, contains('Fambrella 1.0.0, Android 16'));
      expect('$mail', isNot(contains('+')));
      for (final secret in ['ayse', 'Ayşe', 'Pixel', 'yilmaz', 'user-']) {
        expect(text, isNot(contains(secret)), reason: secret);
      }
    });

    testApp('without an app for mails it copies the address', (
      tester,
      app,
    ) async {
      watchLinks(app, hasMail: false);
      final copied = <Object?>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'Clipboard.setData') copied.add(call.arguments);
          return null;
        },
      );
      await app.open(tester, path: '/settings/help');
      await tester.settle();
      await tester.tap(find.text('Bize yaz'));
      await tester.settle();
      expect(copied, [
        {'text': 'support@fambrella.online'},
      ]);
      expect(find.textContaining('Adresi kopyaladık'), findsOneWidget);
    });

    testApp('leads to the common questions and names the emergency number', (
      tester,
      app,
    ) async {
      watchLinks(app);
      await app.open(tester, path: '/settings/help');
      await tester.settle();
      await tester.tap(find.text('Sık sorulan sorular'));
      expect(pages, [LegalPage.help]);
      expect(find.textContaining('112 numarasını ara'), findsOneWidget);
    });

    testApp('says which version this is and where the map comes from', (
      tester,
      app,
    ) async {
      watchLinks(app);
      await app.open(tester, path: Links.settings);
      await tester.settle();
      await tester.tap(find.text('Hakkında'));
      await tester.settle();
      expect(find.text('Sürüm 1.0.0'), findsOneWidget);
      await tester.tap(find.text('Harita verisi'));
      expect(opened, [Uri.parse('https://www.openstreetmap.org/copyright')]);
    });

    testApp('shows what I agreed to, when, and the words of it', (
      tester,
      app,
    ) async {
      watchLinks(app);
      await app.open(tester, path: Links.settings);
      await tester.settle();
      await tester.tap(find.text('Gizlilik ve verilerim'));
      await tester.settle();
      expect(find.text('1 Mart 2026 tarihinde kabul ettin'), findsOneWidget);
      await tester.tap(find.text('Gizlilik Politikası'));
      await tester.tap(find.text('Kullanım Koşulları'));
      expect(pages, [LegalPage.privacy, LegalPage.terms]);
      expect(
        find.text('Sağlık bilgilerin'),
        FbBuild.health ? findsOneWidget : findsNothing,
      );
    });

    testApp('names whose work is inside', (tester, app) async {
      LicenseRegistry.reset();
      addTearDown(LicenseRegistry.reset);
      LicenseRegistry.addLicense(
        () => Stream.fromIterable(const [
          LicenseEntryWithLineBreaks(['zebra'], 'Free as a zebra.'),
          LicenseEntryWithLineBreaks(['Ant', 'zebra'], 'Ants may be used.'),
        ]),
      );
      await app.open(tester, path: '/settings/licences');
      await tester.settle();
      expect(
        tester.getTopLeft(find.text('Ant')).dy,
        lessThan(tester.getTopLeft(find.text('zebra')).dy),
      );
      await tester.tap(find.text('zebra'));
      await tester.settle();
      expect(find.text('Free as a zebra.'), findsOneWidget);
      expect(find.text('Ants may be used.'), findsOneWidget);
    });
  });
}
