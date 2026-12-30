import 'dart:async';

import 'package:fambrella/core/storage/settings_store.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Light, dark, or like the phone.
final themeModeProvider = NotifierProvider<ThemeModeController, ThemeMode>(
  ThemeModeController.new,
);

class ThemeModeController extends Notifier<ThemeMode> {
  static const _key = 'app.theme';

  @override
  ThemeMode build() =>
      ThemeMode.values.asNameMap()[ref.watch(settingsStoreProvider)[_key]] ??
      ThemeMode.system;

  void choose(ThemeMode mode) {
    state = mode;
    unawaited(ref.read(settingsStoreProvider).set(_key, mode.name));
  }
}
