import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';

/// All writes stand in one queue, because an item can only follow its list.
const _queue = 'lists';

/// All lists of the family with everything on them. What this phone could not send yet
/// is already in it.
final listsProvider = cachedRead<List<FamilyList>>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/lists'),
  decode: (json) => readList(json, FamilyList.fromJson),
  refreshOn: const {'list.changed'},
  unsent: Unsent(
    _queue,
    (lists, item) => lists.after((
      method: item.method,
      path: item.path,
      body: item.body,
      at: item.createdAt,
    )),
  ),
);

/// Every change goes through the outbox, so all of them work without internet.
final listWriterProvider = Provider(
  (ref) => ListWriter(
    (write) => ref
        .read(outboxProvider)
        .add(
          queue: _queue,
          method: write.method,
          path: '${ref.read(familyPathProvider)}${write.path}',
          body: write.body,
        ),
  ),
);

/// What the server did not take, for example because the list is deleted. It will not be
/// taken later either, so it does not have to wait any more.
final listRefusalsProvider = StreamProvider<ApiError>((ref) {
  final outbox = ref.watch(outboxProvider.notifier);
  return outbox.results
      .where((result) => result.item.queue == _queue && !result.sent)
      .map((result) {
        unawaited(outbox.discard(result.item.id));
        return result.error!;
      });
});

/// One list, or "not there any more".
final listProvider = NotifierProvider.autoDispose
    .family<ListFinder, AsyncValue<Cached<FamilyList>>, String>(ListFinder.new);

class ListFinder
    extends AutoDisposeFamilyNotifier<AsyncValue<Cached<FamilyList>>, String> {
  DateTime? _missingSince;

  @override
  AsyncValue<Cached<FamilyList>> build(String arg) => ref
      .watch(listsProvider)
      .when(
        loading: AsyncLoading.new,
        error: AsyncError.new,
        data: (lists) {
          final list = lists.value.firstWhereOrNull((list) => list.id == arg);
          return list == null
              ? _missing(lists)
              : AsyncData(Cached(list, at: lists.at, problem: lists.problem));
        },
      );

  /// A message can lead to a list that is newer than what this phone knows, so the
  /// server is asked before anybody reads that it is gone.
  AsyncValue<Cached<FamilyList>> _missing(Cached<List<FamilyList>> lists) {
    final problem = lists.problem;
    if (problem != null) return AsyncError(problem, StackTrace.current);
    if (_missingSince == null) {
      _missingSince = clock.now();
      scheduleMicrotask(() => ref.read(listsProvider.notifier).refresh());
    }
    return lists.at.isBefore(_missingSince!)
        ? const AsyncLoading()
        : const AsyncError(ApiError(ApiErrorCode.notFound), StackTrace.empty);
  }
}

/// What the family usually writes on such a list, the most frequent first.
final suggestionsProvider = cachedReadBy<List<String>, ListKind>(
  request: (ref, kind) => ReadRequest(
    '${ref.watch(familyPathProvider)}/lists/suggestions',
    query: {'kind': kind.wire},
  ),
  decode: (json) => readList(json, (item) => item.str('text')),
);
