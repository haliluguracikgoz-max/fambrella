import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';

/// The page of a running emergency of [memberId], as far as I may know of one.
final runningSosProvider = Provider.autoDispose.family<String?, String>((
  ref,
  memberId,
) {
  final read = ref.watch(_runningProvider);
  final running = read.hasError ? null : read.valueOrNull?.value;
  final his = running?.firstWhereOrNull((sos) => sos.memberId == memberId);
  return his == null ? null : Links.sos(his.id);
});

final _runningProvider = cachedRead<List<({String id, String memberId})>>(
  request: (_) => const ReadRequest('/me/sos'),
  decode: (json) => readList(
    json,
    (sos) => (id: sos.str('id'), memberId: sos.str('memberId')),
  ),
  refreshOn: const {'sos.changed'},
);
