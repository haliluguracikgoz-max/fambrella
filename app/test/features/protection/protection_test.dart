import 'package:clock/clock.dart';
import 'package:fambrella/app/feature_modules.dart';
import 'package:fambrella/features/protection/data/their_protection.dart';
import 'package:fambrella/features/protection/protection_module.dart';

import '../../support/app.dart';
import '../../support/protection.dart';
import '../../support/safety.dart';

const _path = '/protection';
const _kemal = '/member/kemal/protection';
const _kemalsPhone = 'GET $familyPath/members/kemal/protection';

/// "Koruma durumu": can my family reach me, and can I reach them.
void main() {
  Future<void> open(
    WidgetTester tester,
    TestApp app, [
    String to = _path,
  ]) async {
    await app.open(tester, path: to);
    await tester.settle();
  }

  group('this phone', () {
    testApp('all is well: the family around me, and the siren to try', (
      tester,
      app,
    ) async {
      app.phone.core.setLink(
        LinkState(
          connected: true,
          since: clock.now().subtract(const Duration(days: 3)),
        ),
      );
      await open(tester, app);
      expect(find.text('Telefonun hazır'), findsWidgets);
      expect(find.text('Ailen sana her an ulaşabilir'), findsOneWidget);
      expect(find.text('Şu an bağlı'), findsOneWidget);
      expect(find.text('3 gündür'), findsOneWidget);
      await tester.tap(find.text('Sireni dene'));
      expect(app.phone.alert.calls, ['testSiren']);

      expect(find.text('Pil kısıtlaması yok'), findsNothing);
      await tester.tap(find.text('Bütün ayarlar tamam'));
      await tester.settle();
      expect(find.text('Pil kısıtlaması yok'), findsOneWidget);
      expect(find.text('Hatırlatmalar zamanında çalar'), findsOneWidget);
    });

    testApp('the title counts down, and the button goes on to the next', (
      tester,
      app,
    ) async {
      app.phone.core.lacks([Guard.battery, Guard.silentOverride]);
      await open(tester, app);
      expect(find.text('2 ayar eksik'), findsWidgets);
      expect(find.text('Bağlantı kopabilir'), findsOneWidget);
      expect(find.text('Siren çalmayabilir'), findsOneWidget);
      expect(find.text('“Rahatsız Etmeyin” açıkken'), findsOneWidget);
      expect(find.text('Şu an ailene bağlı'), findsOneWidget);
      expect(find.text('Sireni dene'), findsNothing);

      await tester.tap(find.text('Pil kısıtlamasını kaldır'));
      await tester.pump();
      await tester.pump();
      expect(app.phone.core.calls, contains('fix battery'));
      expect(find.text('Pil kısıtlaması yok'), findsOneWidget, reason: 'tick');
      await tester.pump(const Duration(milliseconds: 1200));
      await tester.settle();
      expect(find.text('Pil kısıtlaması yok'), findsNothing);
      expect(find.text('1 ayar eksik'), findsWidgets);

      await tester.tap(find.text('Sirene izin ver'));
      await tester.settle();
      expect(find.text('Telefonun hazır'), findsWidgets);
    });

    testApp('the others open their own setting at once', (tester, app) async {
      app.phone.core.lacks([Guard.battery, Guard.exactAlarm]);
      await open(tester, app);
      await tester.tap(find.text('Hatırlatmalar gecikebilir'));
      await tester.settle();
      expect(app.phone.core.calls, contains('fix exactAlarm'));
      expect(app.phone.core.calls, isNot(contains('fix battery')));
      expect(find.text('1 ayar eksik'), findsWidgets);
    });

    testApp('back without a change: one more line says which switch it is', (
      tester,
      app,
    ) async {
      app.phone.core
        ..lacks([Guard.battery])
        ..refuses = {Guard.battery};
      await open(tester, app);
      expect(find.textContaining('Henüz değişmedi'), findsNothing);
      await tester.tap(find.text('Pil kısıtlamasını kaldır'));
      await tester.settle();
      expect(find.textContaining('Henüz değişmedi'), findsOneWidget);
      expect(find.text('1 ayar eksik'), findsWidgets);
    });

    testApp('a screen of the maker is announced from the start', (
      tester,
      app,
    ) async {
      app.phone.core
        ..lacks([Guard.battery])
        ..steps[Guard.battery] = GuardStep.maker;
      await open(tester, app);
      expect(
        find.textContaining('Telefonun üreticisinin ekranı açılır'),
        findsOneWidget,
      );
    });

    testApp('for the position our own words come first', (tester, app) async {
      app.phone.core.lacks([Guard.backgroundLocation]);
      await open(tester, app);
      expect(find.text('Uygulama kapalıyken konumun gitmez'), findsOneWidget);
      await tester.tap(find.text('Konuma izin ver'));
      await tester.settle();
      expect(app.path, Links.locationDisclosure);
      expect(app.phone.core.calls, isNot(contains('fix backgroundLocation')));
    });

    testApp('the position is one line, though Android asks twice', (
      tester,
      app,
    ) async {
      app.phone.core.lacks([Guard.location, Guard.backgroundLocation]);
      await open(tester, app);
      expect(find.text('1 ayar eksik'), findsWidgets);
      expect(find.text('Konumun gitmez'), findsOneWidget);
    });

    testApp('what a phone does not have is not counted', (tester, app) async {
      app.phone.core
        ..setGuard(Guard.fullScreen, GuardState.unavailable)
        ..lacks([Guard.unused]);
      await open(tester, app);
      expect(find.text('1 ayar eksik'), findsWidgets);
      expect(find.textContaining('kilit ekranında'), findsNothing);
    });

    testApp('total silence stands above everything', (tester, app) async {
      app.phone.core.lacks([Guard.battery, Guard.silentOverride]);
      app.server.answer(
        'GET $familyPath',
        familyJson(
          change: {
            'ayse': {
              'presence': {'state': 'ok', 'ringer': 'total_silence'},
            },
          },
        ),
      );
      await open(tester, app);
      expect(find.text('Siren çalmaz'), findsOneWidget);
      expect(find.text('Telefon tamamen sessizde'), findsOneWidget);
      await tester.tap(find.text('Tam sessizliği kapat'));
      await tester.settle();
      expect(app.phone.core.calls, contains('fix silentOverride'));
    });

    testApp('how often it dropped, and how it was day by day', (
      tester,
      app,
    ) async {
      final now = clock.now();
      LinkDiaryEntry line(Duration ago, String event) =>
          LinkDiaryEntry(at: now.subtract(ago), event: event);
      app.phone.core
        ..lacks([Guard.battery])
        ..diary = [
          line(const Duration(hours: 25), 'connected'),
          line(const Duration(hours: 25, minutes: 20), 'dropped'),
          line(const Duration(hours: 30), 'connected'),
          line(const Duration(hours: 30, minutes: 5), 'dropped'),
          line(const Duration(hours: 31), 'connected'),
        ];
      await open(tester, app);
      expect(find.text('Bağlantı sık sık kopuyor'), findsOneWidget);
      expect(
        find.text('Pil kısıtlaması yüzünden, son 2 günde 2 kez'),
        findsOneWidget,
      );
      await tester.tap(find.text('Şu an ailene bağlı'));
      await tester.settle();
      expect(find.text('Son 2 günde 2 kez koptu'), findsOneWidget);
      expect(find.text('En uzun 20 dk'), findsOneWidget);
      expect(find.text('Hep bağlı'), findsOneWidget);
      expect(find.text('2 kez, 25 dk'), findsOneWidget);
    });

    testApp('a try of the notification goes the whole way', (
      tester,
      app,
    ) async {
      app.server.answer('POST /protection/test', null);
      await open(tester, app);
      await tester.tap(find.text('Şu an bağlı'));
      await tester.settle();
      expect(find.text('Bugün hep bağlıydı'), findsOneWidget);
      await tester.tap(find.text('Bildirimi dene'));
      await tester.settle();
      expect(app.server.called('POST /protection/test'), hasLength(1));
      expect(find.text('Birazdan bir deneme bildirimi gelir'), findsOneWidget);
    });

    testApp('a try without internet says so', (tester, app) async {
      await open(tester, app);
      await tester.tap(find.text('Şu an bağlı'));
      await tester.settle();
      app.setOnline(false);
      await tester.tap(find.text('Bildirimi dene'));
      await tester.settle();
      expect(find.text('Birazdan bir deneme bildirimi gelir'), findsNothing);
      expect(find.text(app.l10n.coreOfflineTitle), findsOneWidget);
    });

    testApp('no connection: it says so and nobody claims the opposite', (
      tester,
      app,
    ) async {
      app.phone.core.setLink(
        LinkState(
          connected: false,
          since: clock.now(),
          reason: LinkReason.noNetwork,
        ),
      );
      await open(tester, app);
      expect(find.text('Şu an bağlı değilsin'), findsWidgets);
      expect(
        find.text('İnternet gelince kendiliğinden bağlanır'),
        findsOneWidget,
      );
      expect(find.text('Telefonun hazır'), findsNothing);
      expect(find.text('Şu an bağlı'), findsNothing);
      expect(find.text('Sireni dene'), findsNothing);
    });

    testApp('between two networks nobody is frightened', (tester, app) async {
      app.phone.core.setLink(
        LinkState(
          connected: false,
          since: clock.now(),
          reason: LinkReason.silent,
        ),
      );
      await open(tester, app);
      expect(find.text('Bağlanıyor'), findsOneWidget);
      expect(find.text('Şu an bağlı değilsin'), findsNothing);
    });
  });

  group('stopping', () {
    testApp('says what stops, asks for the lock, and can be taken back', (
      tester,
      app,
    ) async {
      app.server.answer('GET $familyPath/members/ayse/safety', safetyJson());
      await open(tester, app);
      await tester.tap(find.text('Korumayı durdur'));
      await tester.settle();
      expect(find.text('Koruma dursun mu?'), findsOneWidget);
      expect(find.text('Ailen nerede olduğunu görmez'), findsOneWidget);
      expect(find.textContaining('Yakınların bunu öğrenir'), findsOneWidget);
      expect(find.text('SOS yine çalışır'), findsOneWidget);

      await tester.tap(find.text('Durdur'));
      await tester.settle();
      expect(app.phone.core.calls, contains('pause'));
      expect(find.text('Koruma kapalı'), findsWidgets);
      expect(
        find.text('Ailen sana ulaşamaz, SOS yine çalışır'),
        findsOneWidget,
      );

      await tester.tap(find.text('Korumayı aç'));
      await tester.settle();
      expect(app.phone.core.calls, contains('resume'));
      expect(find.text('Telefonun hazır'), findsWidgets);
    });

    testApp('somebody else who holds the phone does not get past the lock', (
      tester,
      app,
    ) async {
      app.phone.alert.owner = OwnerCheck.cancelled;
      await open(tester, app);
      await tester.tap(find.text('Korumayı durdur'));
      await tester.settle();
      await tester.tap(find.text('Durdur'));
      await tester.settle();
      expect(app.phone.core.calls, isNot(contains('pause')));
      expect(find.text('Koruma dursun mu?'), findsOneWidget);
    });

    testApp('a phone without a lock can stop it too', (tester, app) async {
      app.phone.alert.owner = OwnerCheck.noLock;
      await open(tester, app);
      await tester.tap(find.text('Korumayı durdur'));
      await tester.settle();
      await tester.tap(find.text('Durdur'));
      await tester.settle();
      expect(app.phone.core.calls, contains('pause'));
    });

    testApp('nobody is told when nobody watches over the day', (
      tester,
      app,
    ) async {
      app.server.answer(
        'GET $familyPath/members/ayse/safety',
        safetyJson(watches: false),
      );
      await open(tester, app);
      await tester.tap(find.text('Korumayı durdur'));
      await tester.settle();
      expect(find.textContaining('Yakınların bunu öğrenir'), findsNothing);
    });
  });

  group('in the menu', () {
    void withModule(TestApp app) => app.replace.add(
      featureModulesProvider.overrideWithValue([
        for (final module in featureModules)
          if (const {
            'home',
            'today',
            'sos',
            'chat',
            'family',
          }.contains(module.name))
            module,
        protectionModule,
      ]),
    );

    testApp('says how many are missing', (tester, app) async {
      withModule(app);
      app.phone.core.lacks([Guard.battery, Guard.unused]);
      await open(tester, app, Links.menu);
      expect(find.text('2 ayar eksik'), findsOneWidget);
      await tester.tap(find.text('Koruma durumu'));
      await tester.settle();
      expect(app.path, _path);
    });

    testApp('says nothing when all is well', (tester, app) async {
      withModule(app);
      await open(tester, app, Links.menu);
      expect(find.text('Koruma durumu'), findsOneWidget);
      expect(find.textContaining('eksik'), findsNothing);
      expect(find.text('Kapalı'), findsNothing);
    });

    testApp('says that it is off', (tester, app) async {
      withModule(app);
      await app.phone.core.pause();
      await open(tester, app, Links.menu);
      expect(find.text('Kapalı'), findsOneWidget);
    });
  });

  group('the row on the page of a person', () {
    Future<void> row(
      WidgetTester tester,
      TestApp app,
      Json? theirs, {
      Json change = const {},
    }) async {
      app.server.answer(
        'GET $familyPath',
        familyJson(change: {'kemal': change}),
      );
      if (theirs != null) app.server.answer(_kemalsPhone, theirs);
      await open(tester, app, Links.person('kemal'));
      expect(find.text('Koruma durumu'), findsOneWidget);
    }

    testApp('says that all is well', (tester, app) async {
      await row(tester, app, protectionJson());
      expect(find.text('Tamam'), findsOneWidget);
    });

    testApp('says what the page behind it says', (tester, app) async {
      await row(
        tester,
        app,
        protectionJson(guards: {'battery': 'missing'}),
        change: {
          'presence': {'state': 'ok', 'ringer': 'total_silence'},
        },
      );
      expect(find.text('2 ayar eksik'), findsOneWidget);
      await tester.tap(find.text('Koruma durumu'));
      await tester.settle();
      expect(find.text('Kemal: 2 ayar eksik'), findsWidgets);
    });

    testApp('says that it is off', (tester, app) async {
      await row(
        tester,
        app,
        protectionJson(isConnected: false),
        change: {
          'presence': {'state': 'paused'},
        },
      );
      expect(find.text('Kapalı'), findsOneWidget);
    });

    testApp('claims nothing that we do not know', (tester, app) async {
      await row(tester, app, protectionJson(isConnected: false));
      expect(find.text('Tamam'), findsNothing);
      expect(find.textContaining('eksik'), findsNothing);
    });

    testApp('claims nothing without internet', (tester, app) async {
      await row(tester, app, protectionJson());
      expect(find.text('Tamam'), findsOneWidget);
      app.setOnline(false);
      await tester.settle();
      app.read(theirProtectionProvider('kemal').notifier).refresh().ignore();
      await tester.settle();
      expect(find.text('Tamam'), findsNothing);
    });
  });

  group('somebody else', () {
    /// The family has heard nothing of his phone for a while, but this page knows better.
    FbPersonState face(WidgetTester tester) =>
        tester.widget<FbAvatar>(find.byType(FbAvatar).first).state;

    testApp('what is missing, where it is put right, and a call', (
      tester,
      app,
    ) async {
      app.server.answer(
        _kemalsPhone,
        protectionJson(guards: {'battery': 'missing', 'sms': 'missing'}),
      );
      await open(tester, app, _kemal);
      expect(find.text('Kemal: 1 ayar eksik'), findsWidgets);
      expect(find.text('Bağlantı kopabilir'), findsOneWidget);
      expect(find.text('Şu an bağlı'), findsOneWidget);
      expect(face(tester), FbPersonState.ok);
      expect(
        find.text(
          'Bunu yalnızca kendi telefonunda düzeltebilir: Menü, Koruma durumu',
        ),
        findsOneWidget,
      );
      expect(find.text('Ara'), findsOneWidget);
      expect(find.text('Pil kısıtlamasını kaldır'), findsNothing);
      expect(find.text('Korumayı durdur'), findsNothing);
    });

    testApp('all is well, and nothing to do', (tester, app) async {
      app.server.answer(_kemalsPhone, protectionJson());
      await open(tester, app, _kemal);
      expect(find.text('Kemal ulaşılabilir'), findsWidgets);
      expect(find.text('Bütün ayarlar tamam'), findsOneWidget);
      expect(find.text('Ara'), findsNothing);
      await tester.tap(find.text('Bütün ayarlar tamam'));
      await tester.settle();
      expect(find.text('Uygulama kapalıyken de konumu gelir'), findsOneWidget);
    });

    testApp('a phone that cannot be reached is not called ready', (
      tester,
      app,
    ) async {
      app.server.answer(
        _kemalsPhone,
        protectionJson(isConnected: false, seen: const Duration(hours: 2)),
      );
      await open(tester, app, _kemal);
      expect(find.text('Kemal: telefonuna ulaşılamıyor'), findsWidgets);
      expect(find.text('Son sinyal 2 saat önce'), findsOneWidget);
      expect(find.text('Şu an bağlı'), findsNothing);
      expect(face(tester), FbPersonState.noSignal);
    });

    testApp('nothing heard yet', (tester, app) async {
      app.server.answer(
        _kemalsPhone,
        protectionJson(hasReported: false, isConnected: false, seen: null),
      );
      await open(tester, app, _kemal);
      expect(find.text('Kemal: telefonundan henüz haber yok'), findsWidgets);
      expect(find.textContaining('tamam'), findsNothing);
    });

    testApp('an app that is off is never called well', (tester, app) async {
      app.server.answer(_kemalsPhone, protectionJson(isOff: true));
      await open(tester, app, _kemal);
      expect(find.text('Kemal: Fambrella telefonunda kapalı'), findsWidgets);
      expect(face(tester), FbPersonState.paused);
      expect(find.textContaining('fark edilmez'), findsOneWidget);
      expect(find.textContaining('tamam'), findsNothing);
      expect(find.textContaining('ulaşılabilir'), findsNothing);
    });

    testApp('stopped by the person', (tester, app) async {
      app.server
        ..answer(
          'GET $familyPath',
          familyJson(
            change: {
              'kemal': {
                'presence': {'state': 'paused'},
              },
            },
          ),
        )
        ..answer(_kemalsPhone, protectionJson(isConnected: false));
      await open(tester, app, _kemal);
      expect(find.text('Kemal: koruma kapalı'), findsWidgets);
    });

    testApp('whoever may not see it finds nothing', (tester, app) async {
      app.server.answer('GET $familyPath', familyJson(me: 'can'));
      await open(tester, app, _kemal);
      expect(find.text(app.l10n.coreGoneTitle), findsOneWidget);
      expect(app.server.called(_kemalsPhone), isEmpty);
    });
  });
}
