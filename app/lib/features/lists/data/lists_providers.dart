import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/features/lists/data/family_list.dart';
import 'package:fambrella/features/lists/data/list_writes.dart';
import 'package:fambrella/modules/modules.dart';

/// All lists of the family with everything on them. What this phone could not send yet
/// is already in it.
final listsProvider = cachedRead<List<FamilyList>>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/lists'),
  decode: (json) => readList(json, FamilyList.fromJson),
  refreshOn: const {'list.changed'},
  unsent: const Unsent(listsQueue, withWrite),
);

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

/// Who is in the shop right now: somebody has ticked at least two things in the last
/// half hour, the latest a moment ago, and something is still missing.
String? shopperOf(FamilyList list, {required DateTime now, String? meId}) {
  if (!list.isShopping || list.open.isEmpty) return null;
  DateTime ago(int minutes) => now.subtract(Duration(minutes: minutes));
  final recent = [
    for (final item in list.done)
      if (item.doneBy != null && item.doneAt!.isAfter(ago(30))) item,
  ];
  final latest = recent.firstOrNull;
  if (latest == null || latest.doneBy == meId) return null;
  final hasMore = recent.skip(1).any((item) => item.doneBy == latest.doneBy);
  return hasMore && latest.doneAt!.isAfter(ago(15)) ? latest.doneBy : null;
}
