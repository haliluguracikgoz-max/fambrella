import 'dart:async';

import 'package:fambrella/core/l10n/fb_language.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The language of the app: the chosen one, otherwise the one of the phone.
///
/// Choosing another one changes the screens at once, the native side through the
/// plugin, and the texts from the server through the profile (see the session).
final languageProvider = NotifierProvider<LanguageController, FbLanguage>(
  LanguageController.new,
);

class LanguageController extends Notifier<FbLanguage> {
  static const _key = 'app.language';

  @override
  FbLanguage build() {
    final chosen = FbLanguage.fromCode(ref.watch(settingsStoreProvider)[_key]);
    return chosen ??
        FbLanguage.ofDevice(WidgetsBinding.instance.platformDispatcher.locales);
  }

  Future<void> choose(FbLanguage language) async {
    state = language;
    await Future.wait([
      ref.read(settingsStoreProvider).set(_key, language.code),
      quietly(() => ref.read(fbCoreProvider).setLanguage(language.code)),
    ]);
  }
}
