import 'package:clock/clock.dart';
import 'package:fambrella/features/today/data/today_plan.dart';
import 'package:fambrella/features/today/ui/today_list.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Bugün": collects the `today` part of every module.
class TodayScreen extends ConsumerWidget {
  const TodayScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => FbPage.root(
    title: context.format.longDay(ref.watch(dayProvider)),
    onRefresh: () async => ref.invalidate(familyProvider),
    // The light moves on with the time.
    body: FbLiveBuilder(
      builder: (context) =>
          Consumer(builder: (context, ref, _) => _body(context, ref)),
    ),
  );

  Widget _body(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final sources = [
      for (final module in ref.watch(featureModulesProvider)) ?module.today,
    ]..sort((a, b) => a.order.compareTo(b.order));
    final parts = [
      for (final source in sources) ?source.items?.call(context, ref),
    ];
    final footers = [
      for (final source in sources) ?source.footer?.call(context, ref),
    ];
    final plan = TodayPlan.of([
      for (final part in parts) ...part.items,
    ], clock.now());
    final problem = parts.map((part) => part.problem).nonNulls.firstOrNull;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!plan.isEmpty)
          TodayList(plan)
        else if (parts.any((part) => part.isLoading))
          const FbSkeletonRows()
        else if (problem != null)
          FbErrorState(
            error: problem,
            onRetry: () => ref.invalidate(familyProvider),
          )
        else
          Padding(
            padding: FbSpace.page,
            child: Text(
              l10n.todayEmpty,
              style: context.type.body.tinted(context.colors.inkSoft),
            ),
          ),
        for (final footer in footers) ...[
          const SizedBox(height: FbSpace.group),
          footer,
        ],
      ],
    );
  }
}
