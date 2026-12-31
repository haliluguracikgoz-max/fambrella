import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/modules/modules.dart';

/// Words that were typed into a conversation and not sent. They are still there after a
/// call, after a look at the map and after a restart.
final draftProvider = NotifierProvider.family<Draft, String, String>(Draft.new);

class Draft extends FamilyNotifier<String, String> {
  /// Not with every letter.
  static const _pause = Duration(milliseconds: 600);

  Timer? _saving;

  CacheStore get _store => ref.read(cacheStoreProvider);
  String get _key => 'chat/draft/$arg';

  @override
  String build(String arg) {
    ref
      ..watch(accountKeyProvider)
      ..onDispose(() {
        _saving?.cancel();
        _saving = null;
      });
    unawaited(_recall());
    return '';
  }

  Future<void> _recall() async {
    final saved = (await _store.read(_key))?.json;
    if (saved is String && state.isEmpty && _saving == null) state = saved;
  }

  void keep(String text) {
    final words = text.trim().isEmpty ? '' : text;
    if (words == state) return;
    state = words;
    _saving?.cancel();
    _saving = Timer(_pause, () => unawaited(_save(words)));
  }

  /// On a full phone the words simply are not kept.
  Future<void> _save(String words) => quietly(
    () => words.isEmpty
        ? _store.remove(_key)
        : _store.write(_key, words, clock.now()),
  );
}
