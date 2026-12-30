import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';

/// What all features add to "Bugün", by the order of their footers.
final todaySourcesProvider = Provider<List<TodaySource>>(
  (ref) => [
    for (final module in ref.watch(featureModulesProvider)) ?module.today,
  ].sortedBy<num>((source) => source.order),
);
