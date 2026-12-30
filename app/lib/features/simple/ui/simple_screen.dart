import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Four to six large tiles, no tabs, no map. A question takes the upper half.
class SimpleScreen extends ConsumerWidget {
  const SimpleScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final modules = ref.watch(featureModulesProvider);
    final prompt = modules
        .map((module) => module.simplePrompt?.call(context, ref))
        .nonNulls
        .firstOrNull;
    final tiles = [
      for (final module in modules)
        for (final tile in module.simpleTiles)
          if (tile.isVisible?.call(ref) ?? true) tile,
    ]..sort((a, b) => a.order.compareTo(b.order));
    return Scaffold(
      backgroundColor: context.colors.ground,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (prompt != null) Expanded(child: prompt),
            Expanded(
              child: ListView.separated(
                padding: const EdgeInsets.all(20),
                itemCount: tiles.length,
                separatorBuilder: (_, _) => const SizedBox(height: 12),
                itemBuilder: (context, i) => SimpleTileButton(
                  tiles[i],
                  detail: tiles[i].detail?.call(context, ref),
                  onPressed: () => tiles[i].onPressed(context, ref),
                  label: tiles[i].label(l10n),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// One tile: at least 96 high, icon and words at 26.
class SimpleTileButton extends StatelessWidget {
  const SimpleTileButton(
    this.tile, {
    required this.label,
    required this.onPressed,
    this.detail,
    super.key,
  });

  final SimpleTile tile;
  final String label;
  final String? detail;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final isEmergency = tile.isEmergency;
    final foreground = isEmergency ? c.onSos : c.ink;
    final content = Container(
      constraints: const BoxConstraints(minHeight: 104),
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
      child: Row(
        children: [
          Icon(tile.icon, size: 40, color: foreground),
          const SizedBox(width: 20),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: context.type.title.tinted(foreground)),
                if (isEmergency)
                  Text(
                    context.l10n.coreHoldHint(n: 2),
                    style: context.type.body.tinted(foreground),
                  )
                else if (detail != null)
                  Text(detail!, style: context.type.body.tinted(c.inkSoft)),
              ],
            ),
          ),
        ],
      ),
    );
    if (!isEmergency) {
      return FbCard(onTap: onPressed, padding: EdgeInsets.zero, child: content);
    }
    return Semantics(
      button: true,
      label: '$label, ${context.l10n.coreHoldHint(n: 2)}',
      onTap: onPressed,
      excludeSemantics: true,
      child: GestureDetector(
        onLongPress: onPressed,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: c.sos,
            borderRadius: FbRadius.cardAll,
          ),
          child: content,
        ),
      ),
    );
  }
}
