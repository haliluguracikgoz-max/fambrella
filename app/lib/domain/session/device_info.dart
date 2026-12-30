import 'package:device_info_plus/device_info_plus.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:uuid/uuid.dart';

/// `DeviceInfo` of `docs/api/core.md` without the language.
final deviceInfoProvider = FutureProvider<Json>((ref) async {
  final settings = ref.watch(settingsStoreProvider);
  final package = await PackageInfo.fromPlatform();
  final timezone = await FlutterTimezone.getLocalTimezone();
  final (platform, model, os) = switch (defaultTargetPlatform) {
    TargetPlatform.iOS => await _ios(),
    _ => await _android(),
  };
  return {
    'installId': await _installId(settings),
    'kind': _isTablet ? 'tablet' : 'phone',
    'platform': platform,
    'model': model,
    'osVersion': os,
    'appVersion': package.version,
    'timezone': timezone.identifier,
  };
});

/// A phone counts before a tablet when somebody has both.
bool get _isTablet {
  final view = PlatformDispatcher.instance.implicitView;
  if (view == null) return false;
  return view.display.size.shortestSide / view.display.devicePixelRatio >= 600;
}

Future<(String, String, String)> _android() async {
  final info = await DeviceInfoPlugin().androidInfo;
  return (
    'android',
    '${info.manufacturer} ${info.model}',
    info.version.release,
  );
}

Future<(String, String, String)> _ios() async {
  final info = await DeviceInfoPlugin().iosInfo;
  return ('ios', info.utsname.machine, info.systemVersion);
}

/// Stays the same until the app is removed, so that signing in again does not leave
/// a second device behind.
Future<String> _installId(SettingsStore settings) async {
  const key = 'app.installId';
  final known = settings[key];
  if (known != null) return known;
  final made = const Uuid().v4();
  await settings.set(key, made);
  return made;
}
