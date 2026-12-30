import 'dart:async';

import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/modules/modules.dart';

/// Switches the big buttons on or off for [member], on every phone of theirs. Needs the
/// internet. `gate` then opens the other interface by itself.
Future<void> setBigButtons(
  WidgetRef ref,
  Member member, {
  required bool isOn,
}) async {
  final path = ref.read(familyPathProvider);
  final family = ref.read(familyProvider.notifier);
  await ref.read(apiProvider).patch('$path/members/${member.id}', {
    'simpleMode': isOn,
  });
  await family.refresh();
}

/// Whether the big buttons still have to introduce themselves on this phone, because
/// somebody else may have switched them on.
final introProvider = NotifierProvider<Intro, bool>(Intro.new);

class Intro extends Notifier<bool> {
  static const _key = 'user.simple.intro';

  @override
  bool build() {
    ref
      ..watch(accountKeyProvider)
      ..listen(simpleModeProvider, (_, isOn) {
        if (!isOn) again();
      });
    return ref.watch(settingsStoreProvider)[_key] != 'done';
  }

  /// They know what the big buttons are.
  void done() => _set('done');

  /// The next time they are switched on, they introduce themselves again.
  void again() => _set(null);

  void _set(String? value) {
    state = value == null;
    unawaited(ref.read(settingsStoreProvider).set(_key, value));
  }
}

/// Whether the big buttons still have to be suggested. Somebody who joins as an elder is
/// asked once on their phone, and never again after an answer.
final suggestionProvider = NotifierProvider<Suggestion, bool>(Suggestion.new);

class Suggestion extends Notifier<bool> {
  static const _key = 'user.simple.suggested';

  @override
  bool build() {
    ref.watch(accountKeyProvider);
    final me = ref.watch(meProvider);
    return me != null &&
        me.role == Role.elder &&
        !me.simpleMode &&
        ref.watch(settingsStoreProvider)[_key] != 'done';
  }

  /// Yes, "Şimdi değil", or they went back.
  void answered() {
    state = false;
    unawaited(ref.read(settingsStoreProvider).set(_key, 'done'));
  }
}
