import 'dart:async';

import 'package:fambrella/features/sos/data/silent_choice.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Where a silent SOS begins. Whoever needs it has no time to read, so the button comes
/// first, and below it what will happen, for whoever looks at it in peace.
///
/// Nothing on it is red or can be read from a distance, and it looks the same while one
/// is running: holding the button then leads back to it.
class SilentScreen extends ConsumerWidget {
  const SilentScreen({super.key});

  Future<void> _start(BuildContext context, WidgetRef ref) async {
    final router = GoRouter.of(context);
    try {
      final id = await ref.read(fbAlertProvider).startSos(kind: SosKind.silent);
      // From a list, back leads home and not to a page that says what it is.
      // check:ignore the own help comes first
      router.go(Links.home);
      // check:ignore the same
      unawaited(router.push(Links.sos(id)));
    } on Exception {
      // check:ignore never with nothing: the page with the emergency number
      router.go(Links.emergency);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final t = context.type;
    final l10n = context.l10n;
    final reachesNobody = ref.watch(silentReachesNobodyProvider);
    Widget words(
      String text, {
      double top = 12,
      bool isQuiet = false,
      String? spoken,
    }) => Padding(
      padding: EdgeInsets.fromLTRB(20, top, 20, 0),
      child: Text(
        text,
        semanticsLabel: spoken,
        style: isQuiet ? t.caption.tinted(c.inkSoft) : t.body,
      ),
    );

    return FbPage(
      title: l10n.sosSilent,
      slivers: [
        SliverFillRemaining(
          hasScrollBody: false,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 4),
              Center(
                child: FbHoldButton(
                  label: l10n.sosSilent,
                  size: 168,
                  color: c.action,
                  haptics: false,
                  onHeld: () => unawaited(_start(context, ref)),
                  child: Text(
                    l10n.coreHold,
                    textAlign: TextAlign.center,
                    textScaler: MediaQuery.textScalerOf(
                      context,
                    ).clamp(maxScaleFactor: 1.4),
                    style: t.heading.tinted(c.onAction),
                  ),
                ),
              ),
              words(
                '${l10n.sosSilentQuiet} ${l10n.sosSilentLooks}',
                top: 28 - FbHoldButton.ringSpace,
              ),
              words(l10n.sosSilentTicks),
              const SizedBox(height: 12),
              _Ticks(1, l10n.sosSilentSent),
              _Ticks(2, l10n.sosSilentSeen),
              _Ticks(3, l10n.sosSilentComing),
              words(
                l10n.sosSilentToEnd,
                top: 6,
                spoken: l10n.sosSilentToEndSpoken(action: l10n.listsRename),
              ),
              words(l10n.sosSilentOutside, isQuiet: true),
              const SizedBox(height: FbSpace.group),
              const Spacer(),
              FbRow(
                title: l10n.sosSilentWho,
                // For everybody the same. Only when it would be in vain it says so.
                subtitle: reachesNobody ? l10n.sosSilentNobody : null,
                arrow: true,
                onTap: () => unawaited(context.push(Links.silentSosPeople)),
              ),
              SizedBox(height: 8 + MediaQuery.paddingOf(context).bottom),
            ],
          ),
        ),
      ],
    );
  }
}

/// One, two or three ticks and what they say, laid out as they will sink into the basket.
class _Ticks extends StatelessWidget {
  const _Ticks(this.count, this.meaning);

  final int count;
  final String meaning;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsetsDirectional.fromSTEB(20, 0, 20, 6),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Semantics(
          label: context.format.number(count),
          child: SizedBox(
            width: 76,
            height: 24 * context.textScale,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              spacing: 4,
              children: [
                for (var i = 0; i < count; i++)
                  Icon(FbIcons.check, size: 20, color: context.colors.inkSoft),
              ],
            ),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(child: Text(meaning, style: context.type.body)),
      ],
    ),
  );
}
