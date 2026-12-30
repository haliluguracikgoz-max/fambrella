import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/today/data/today_sources.dart';
import 'package:fambrella/features/today/ui/today_list.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Bugün": collects the `today` part of every module.
class TodayScreen extends StatelessWidget {
  const TodayScreen({super.key});

  /// The light and words like "12 dk sonra" move on with the time.
  @override
  Widget build(BuildContext context) => FbLiveBuilder(
    builder: (_) => Consumer(builder: (context, ref, _) => _page(context, ref)),
  );

  static Widget _page(BuildContext context, WidgetRef ref) {
    final sources = ref.watch(todaySourcesProvider);
    final parts = [
      for (final source in sources) ?source.items?.call(context, ref),
    ];
    final adds = [
      for (final source in sources)
        for (final add in source.adds)
          if (add.isVisible?.call(ref) ?? true) add,
    ].sortedBy<num>((add) => add.order);
    return FbPage.root(
      title: context.format.sentence(
        context.format.longDay(ref.watch(dayProvider)),
      ),
      actions: [
        if (adds.isNotEmpty)
          FbIconButton(
            FbIcons.plus,
            label: context.l10n.coreAdd,
            onPressed: () => unawaited(_add(context, adds)),
          ),
      ],
      onRefresh: () =>
          Future.wait([for (final part in parts) ?part.refresh?.call()]),
      body: _Day(
        parts,
        footers: [
          for (final source in sources) ?source.footer?.call(context, ref),
        ],
      ),
    );
  }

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
    final items = [for (final part in parts) ...part.items];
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
        if (items.isNotEmpty) ...[
          if (problem != null) _Incomplete(onRetry: _retry),
          TodayList(items),
        ] else if (parts.any((part) => part.isLoading))
          const FbSkeletonRows(avatar: false)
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
        ...footers,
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
  Widget build(BuildContext context) {
    final warn = context.colors.warn;
    return FbTap(
      onTap: onRetry,
      child: Padding(
        padding: FbSpace.page.add(const EdgeInsets.symmetric(vertical: 15)),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 8,
          children: [
            Icon(FbIcons.warningCircle, size: 18, color: warn),
            Expanded(
              child: Text.rich(
                TextSpan(
                  text: '${context.l10n.todayIncomplete} ',
                  children: [
                    TextSpan(
                      text: context.l10n.coreRetry,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
                style: context.type.caption.tinted(warn),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
