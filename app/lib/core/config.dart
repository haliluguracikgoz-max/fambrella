import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Addresses come from the build, never from the code:
/// `flutter run --dart-define-from-file=config/local.json`.
class AppConfig {
  const AppConfig({
    required this.apiBase,
    required this.mapBase,
    required this.siteBase,
  });

  factory AppConfig.fromBuild() {
    const api = String.fromEnvironment('API_BASE');
    const map = String.fromEnvironment('MAP_BASE');
    const site = String.fromEnvironment('SITE_BASE');
    if (api.isEmpty) {
      throw StateError(
        'API_BASE is missing. Build with '
        '--dart-define-from-file=config/local.json (or production.json).',
      );
    }
    return AppConfig(
      apiBase: Uri.parse(api),
      mapBase: Uri.parse(map.isEmpty ? api : map),
      siteBase: Uri.parse(site.isEmpty ? api : site),
    );
  }

  final Uri apiBase;
  final Uri mapBase;
  final Uri siteBase;

  /// `/v1/ws` with ws or wss.
  Uri get liveUrl => apiBase.replace(
    scheme: apiBase.scheme == 'https' ? 'wss' : 'ws',
    path: '${apiBase.path}/v1/ws',
  );

  /// The link in an invitation: `<site>/i/<code>`.
  Uri inviteUrl(String code) =>
      siteBase.replace(path: '${siteBase.path}/i/$code');
}

/// Set once in `main`.
final appConfigProvider = Provider<AppConfig>(
  (ref) => throw UnimplementedError('appConfigProvider is set in main'),
);
