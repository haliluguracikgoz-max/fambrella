import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/features/today/data/today_plan.dart';
import 'package:fambrella/features/today/ui/today_list.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Bugün": collects the `today` part of every module.
class TodayScreen extends ConsumerWidget {
  const TodayScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final sources = [
      for (final module in ref.watch(featureModulesProvider)) ?module.today,
    ].sortedBy<num>((source) => source.order);
    final adds = [
      for (final source in sources)
        for (final add in source.adds)
          if (add.isVisible?.call(ref) ?? true) add,
    ].sortedBy<num>((add) => add.order);
    return FbPage.root(
      title: context.format.longDay(ref.watch(dayProvider)),
      actions: [
        if (adds.isNotEmpty)
          FbIconButton(
            FbIcons.plus,
            label: context.l10n.coreAdd,
            onPressed: () => unawaited(_add(context, adds)),
          ),
      ],
      onRefresh: () => Future.wait([
        for (final source in sources)
          ?_partOf(source, context, ref)?.refresh?.call(),
      ]),
      // The light moves on with the time.
      body: FbLiveBuilder(
        builder: (context) => Consumer(
          builder: (context, ref, _) => _Day(
            [for (final source in sources) ?_partOf(source, context, ref)],
            footers: [
              for (final source in sources) ?source.footer?.call(context, ref),
            ],
          ),
        ),
      ),
    );
  }

  static TodayItems? _partOf(
    TodaySource source,
    BuildContext context,
    WidgetRef ref,
  ) => source.items?.call(context, ref);

  static Future<void> _add(BuildContext context, List<TodayAdd> adds) async {
    final path = adds.length == 1
        ? adds.single.path
        : await showFbSheet<String>(
            context,
            builder: (context) => FbSheet(
              title: context.l10n.todayAdd,
              children: [
                for (final add in adds)
                  FbRow(
                    icon: add.icon,
                    title: add.label(context.l10n),
                    onTap: () => Navigator.of(context).pop(add.path),
                  ),
              ],
            ),
          );
    if (path != null && context.mounted) unawaited(context.push(path));
  }
}

class _Day extends StatelessWidget {
  const _Day(this.parts, {required this.footers});

  final List<TodayItems> parts;
  final List<Widget> footers;

  @override
  Widget build(BuildContext context) {
    final plan = TodayPlan.of([
      for (final part in parts) ...part.items,
    ], clock.now());
    final savedAt = parts.map((part) => part.savedAt).nonNulls.minOrNull;
    final problem = parts.map((part) => part.problem).nonNulls.firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: FbSpace.x1),
        if (savedAt != null)
          Padding(
            padding: FbSpace.page.copyWith(bottom: FbSpace.item),
            child: FbOfflineNote(since: savedAt),
          ),
        if (!plan.isEmpty) ...[
          if (problem != null) _Incomplete(onRetry: _retry),
          TodayList(plan),
        ] else if (parts.any((part) => part.isLoading))
          const FbSkeletonRows()
        else if (problem != null)
          FbErrorState(error: problem, onRetry: _retry)
        else
          Padding(
            padding: FbSpace.page,
            child: Text(
              context.l10n.todayEmpty,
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

  void _retry() {
    for (final part in parts) {
      if (part.problem != null) unawaited(part.refresh?.call());
    }
  }
}

/// Some entries are there and some are not. Nobody may take that for the whole day.
class _Incomplete extends StatelessWidget {
  const _Incomplete({required this.onRetry});

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Padding(
    padding: FbSpace.page.copyWith(bottom: FbSpace.item),
    child: FbBanner(
      tone: FbTone.warn,
      icon: FbIcons.warningCircle,
      title: context.l10n.todayIncomplete,
      message: context.l10n.todayIncompleteBody,
      actionLabel: context.l10n.coreRetry,
      onAction: onRetry,
    ),
  );
}
