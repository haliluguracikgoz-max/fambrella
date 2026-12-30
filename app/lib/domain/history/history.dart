import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/day.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:fambrella/domain/history/history_day.dart';
import 'package:fambrella/domain/sharing/locations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

export 'package:fambrella/domain/history/history_day.dart';

typedef DayOf = ({String memberId, DateTime day});

/// Where somebody was on a day: `ref.watch(historyProvider((memberId: id, day: day)))`.
/// Today grows while one looks at it.
final historyProvider = cachedReadBy<HistoryDay, DayOf>(
  request: (ref, of) {
    if (of.day == ref.watch(dayProvider)) {
      ref.watch(_progressProvider(of.memberId));
    }
    return ReadRequest(
      '${ref.watch(familyPathProvider)}/members/${of.memberId}/history',
      query: {'day': dayToJson(of.day)},
    );
  },
  decode: (json) => HistoryDay.fromJson(json! as Json),
);

/// Changes when somebody was heard again, but not more often than every five minutes.
final _progressProvider = Provider.autoDispose.family<int?, String>((
  ref,
  memberId,
) {
  final at = ref.watch(
    locationsProvider.select((read) => read.valueOrNull?.value[memberId]),
  );
  return at == null
      ? null
      : at.point.at.millisecondsSinceEpoch ~/
            const Duration(minutes: 5).inMilliseconds;
});
