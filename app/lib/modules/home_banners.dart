import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/modules/feature_module.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// What is most urgent right now, collected from all features. Never more than two.
List<HomeBanner> mostUrgent(List<HomeBanner> all, {int max = 2}) {
  final sorted = [...all]
    ..sort((a, b) {
      final byPriority = a.priority.index.compareTo(b.priority.index);
      if (byPriority != 0) return byPriority;
      final (first, second) = (a.at, b.at);
      if (first == null && second == null) return 0;
      if (first == null) return 1;
      if (second == null) return -1;
      return second.compareTo(first);
    });
  return sorted.take(max).toList();
}

/// The banners above the map.
class HomeBanners extends ConsumerWidget {
  const HomeBanners({required this.onHeight, super.key});

  /// How high they are together, 0 without any. Said at once, before they have grown.
  final ValueChanged<double> onHeight;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final banners = mostUrgent([
      for (final module in ref.watch(featureModulesProvider))
        ...?module.homeBanners?.call(ref),
    ]);
    return AnimatedSize(
      duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
      curve: FbMotion.ease,
      alignment: Alignment.topCenter,
      child: FbMeasured(
        onHeight: onHeight,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          spacing: FbSpace.x2,
          children: [
            for (final banner in banners)
              KeyedSubtree(
                key: ValueKey(banner.id),
                child: Builder(builder: banner.builder),
              ),
          ],
        ),
      ),
    );
  }
}
