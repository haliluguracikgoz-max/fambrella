import 'package:fambrella/features/feed/data/feed.dart';
import 'package:fambrella/features/feed/data/feed_lines.dart';
import 'package:fambrella/modules/modules.dart';

String _path(Ref ref) => '${ref.watch(familyPathProvider)}/feed';

/// The newest entries, of everybody or of one member. The list opens with them, also
/// without internet.
final newestFeedProvider = cachedReadBy<FeedPage, String?>(
  request: (ref, memberId) =>
      ReadRequest(_path(ref), query: {'memberId': memberId}),
  decode: (json) => FeedPage.fromJson(json! as Json),
  refreshOn: const {'feed.added', 'feed.changed'},
);

/// What the list knows so far. The older entries are only fetched when somebody scrolls
/// down to them, and they are not kept on the phone.
final feedProvider = NotifierProvider.autoDispose
    .family<FeedNotifier, Feed, String?>(FeedNotifier.new);

class FeedNotifier extends AutoDisposeFamilyNotifier<Feed, String?> {
  Future<void>? _loading;
  bool _isDisposed = false;

  @override
  Feed build(String? arg) {
    _isDisposed = false;
    ref.onDispose(() => _isDisposed = true);
    final newest = ref.watch(newestFeedProvider(arg)).valueOrNull?.value;
    return newest == null
        ? const Feed()
        : (stateOrNull ?? const Feed()).withNewest(newest);
  }

  /// Fetches the page below. Throws an [ApiError].
  Future<void> loadOlder() =>
      _loading ??= _loadOlder().whenComplete(() => _loading = null);

  Future<void> _loadOlder() async {
    final before = state.next;
    if (before == null) return;
    final json = await ref
        .read(apiProvider)
        .get(
          '${ref.read(familyPathProvider)}/feed',
          query: {'memberId': arg, 'before': before},
        );
    // The list may have started anew meanwhile.
    if (_isDisposed || state.next != before) return;
    state = state.withOlder(FeedPage.fromJson(json! as Json));
  }
}

/// The same as the lines one reads.
final feedDaysProvider = Provider.autoDispose.family<List<FeedDay>, String?>(
  (ref, memberId) => foldFeed(ref.watch(feedProvider(memberId)).entries),
);
