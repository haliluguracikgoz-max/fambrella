import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

/// Hands an address to the app of the phone that is made for it: mail, browser, Google
/// Play. False when there is none.
final openOutsideProvider = Provider<Future<bool> Function(Uri uri)>(
  (_) => (uri) async {
    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } on PlatformException {
      // This is how Android says that no app fits.
      return false;
    }
  },
);
