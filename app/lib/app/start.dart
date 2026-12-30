import 'package:fambrella/app/feature_modules.dart';
import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/map/real_map.dart';
import 'package:fambrella/core/outbox/outbox_store.dart';
import 'package:fambrella/core/server_clock.dart';
import 'package:fambrella/core/storage/app_database.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/domain/session/session_store.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Opens what has to be there before the first frame.
Future<List<Override>> prepareApp(AppConfig config, ServerClock time) async {
  FbFormat.prepare();
  LicenseRegistry.addLicense(_fontLicenses);
  final database = await AppDatabase.open();
  final settings = await SettingsStore.load(database);
  const sessions = SecureSessionStore();
  final (saved, isEnded) = await (
    sessions.read(),
    isEndedElsewhere(FbCore.instance),
  ).wait;
  return [
    ...appOverrides,
    appConfigProvider.overrideWithValue(config),
    serverClockProvider.overrideWithValue(time),
    settingsStoreProvider.overrideWithValue(settings),
    savedSessionProvider.overrideWithValue(isEnded ? null : saved),
    endedElsewhereProvider.overrideWithValue(isEnded),
    sessionStoreProvider.overrideWithValue(sessions),
    cacheStoreProvider.overrideWithValue(DatabaseCacheStore(database)),
    outboxStoreProvider.overrideWithValue(DatabaseOutboxStore(database)),
    mapBuilderProvider.overrideWithValue(RealMap.new),
  ];
}

/// What the app and the tests have in common.
final appOverrides = <Override>[
  ...domainOverrides,
  featureModulesProvider.overrideWithValue(featureModules),
];

Stream<LicenseEntry> _fontLicenses() async* {
  for (final (package, file) in const [
    ('Figtree', 'assets/fonts/OFL-Figtree.txt'),
    ('IBM Plex Sans Arabic', 'assets/fonts/OFL-IBMPlexSansArabic.txt'),
    ('Phosphor Icons', 'assets/fonts/LICENSE-Phosphor.txt'),
  ]) {
    yield LicenseEntryWithLineBreaks([
      package,
    ], await rootBundle.loadString(file));
  }
}
