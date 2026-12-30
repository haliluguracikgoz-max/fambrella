import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

/// Pages of our website that the app has to link to.
enum LegalPage {
  terms('/terms'),
  privacy('/privacy'),
  help('/help');

  const LegalPage(this.path);

  final String path;
}

/// Opens one of them in the language of the app. Nothing happens on a phone without any
/// browser.
final openLegalPageProvider = Provider<Future<void> Function(LegalPage page)>(
  (ref) =>
      (page) => quietly(
        () => launchUrl(
          legalPageUrl(
            ref.read(appConfigProvider).siteBase,
            page,
            ref.read(languageProvider).code,
          ),
          mode: LaunchMode.inAppBrowserView,
        ),
      ),
);

Uri legalPageUrl(Uri site, LegalPage page, String language) => site.replace(
  path: '${site.path}${page.path}',
  queryParameters: {'lang': language},
);
