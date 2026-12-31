import 'dart:async';
import 'dart:io';

import 'package:fambrella/core/api/api_client.dart';
import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/last_touch.dart';
import 'package:fambrella/core/live/live_connection.dart';
import 'package:fambrella/core/media/file_sharing.dart';
import 'package:fambrella/core/media/media_store.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/network.dart';
import 'package:fambrella/core/outbox/outbox.dart';
import 'package:fambrella/core/outbox/outbox_store.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

// The shared machinery, wired together. Tests replace single providers.

/// Provided by the session in `domain/session`.
final tokenSourceProvider = Provider<TokenSource>(
  (ref) => throw UnimplementedError('tokenSourceProvider is set by the app'),
);

/// Changes when somebody else signs in, so that nothing of the person before stays on
/// screen. Provided by the session.
final accountKeyProvider = Provider<String?>((ref) => null);

final apiProvider = Provider<ApiClient>(
  (ref) => ApiClient(
    base: ref.watch(appConfigProvider).apiBase,
    tokens: ref.watch(tokenSourceProvider),
    language: () => ref.read(languageProvider).code,
  ),
);

final liveProvider = Provider<LiveConnection>((ref) {
  final touch = ref.watch(lastTouchProvider);
  final live = LiveConnection(
    url: ref.watch(appConfigProvider).liveUrl,
    token: ({force = false}) => ref.read(apiProvider).freshToken(force: force),
    isSomebodyHere: () => touch.isHere,
  );
  touch.addListener(live.somebodyIsBack);
  onNetworkBack(ref, live.retryNow);
  ref
    ..onDispose(() => touch.removeListener(live.somebodyIsBack))
    ..onDispose(live.dispose);
  return live;
});

/// Whether the live connection is up, for quiet hints like "bağlanıyor".
final liveStatusProvider = StreamProvider<LiveStatus>((ref) {
  final status = ref.watch(liveProvider).status;
  final out = StreamController<LiveStatus>()..add(status.value);
  void changed() => out.add(status.value);
  status.addListener(changed);
  ref
    ..onDispose(() => status.removeListener(changed))
    ..onDispose(out.close);
  return out.stream;
});

final outboxStoreProvider = Provider<OutboxStore>((ref) => MemoryOutboxStore());

/// Writes that must not be lost. `ref.watch(outboxProvider).items` lists what waits.
final outboxProvider = ChangeNotifierProvider<Outbox>((ref) {
  final outbox = Outbox(
    store: ref.watch(outboxStoreProvider),
    api: ref.watch(apiProvider),
  );
  onNetworkBack(ref, outbox.kick);
  return outbox;
});

/// What waits in one queue, for example `chat/<conversation>`.
final waitingProvider = Provider.autoDispose.family<List<OutboxItem>, String>(
  (ref, queue) => [
    for (final item in ref.watch(outboxProvider).items)
      if (item.queue == queue) item,
  ],
);

/// Photos and voice messages on this phone.
final mediaProvider = Provider<MediaStore>((ref) {
  var back = Completer<void>();
  onNetworkBack(ref, () {
    back.complete();
    back = Completer<void>();
  });
  return MediaStore(
    download: (url) => ref.read(apiProvider).bytes(url),
    folder: () async =>
        Directory(p.join((await getApplicationCacheDirectory()).path, 'media')),
    networkBack: () =>
        ref.read(networkProvider).valueOrNull == false ? back.future : null,
  );
});

/// Forgets everything that was saved about the person who was signed in.
Future<void> clearPersonalData(Ref ref) async {
  await ref.read(outboxProvider).clear();
  await ref.read(cacheStoreProvider).clear();
  await ref.read(mediaProvider).clear();
  await quietly(ref.read(fileSharingProvider).clear);
}
