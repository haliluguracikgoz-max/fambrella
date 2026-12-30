import 'dart:convert';

import 'package:flutter/services.dart';

bool _loaded = false;

/// The real fonts and icons of the app instead of the grey boxes of the test font.
Future<void> loadAppFonts() async {
  if (_loaded) return;
  _loaded = true;
  final manifest =
      jsonDecode(await rootBundle.loadString('FontManifest.json'))
          as List<dynamic>;
  for (final entry in manifest.cast<Map<String, dynamic>>()) {
    final loader = FontLoader(entry['family'] as String);
    for (final font
        in (entry['fonts'] as List<dynamic>).cast<Map<String, dynamic>>()) {
      loader.addFont(rootBundle.load(font['asset'] as String));
    }
    await loader.load();
  }
}
