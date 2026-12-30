import 'dart:async';
import 'dart:math' as math;

import 'package:collection/collection.dart';
import 'package:fambrella/app/router.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Puts the most urgent [RunningStrip] of all features under the clock and every page
/// below it. For the pages the clock has only become higher.
class StripFrame extends ConsumerStatefulWidget {
  const StripFrame({required this.child, super.key});

  final Widget child;

  @override
  ConsumerState<StripFrame> createState() => _StripFrameState();
}

class _StripFrameState extends ConsumerState<StripFrame> {
  /// Still there while it slides away.
  RunningStrip? _last;

  /// The own SOS has the screen for itself: a strip above it would move the button that
  /// ends it, and lead away from it.
  bool _isOwnHelp(String path) {
    final own = ref.watch(ownSosProvider).valueOrNull;
    if (own == null || own.stage == SosStage.ended) return false;
    if (path == Links.emergency) return own.kind != SosKind.silent;
    return '$path/'.startsWith('${Links.sos(own.id)}/');
  }

  @override
  Widget build(BuildContext context) {
    final path = ref.watch(pathProvider);
    final strips = ref
        .watch(featureModulesProvider)
        .map((module) => module.strip?.call(ref))
        .nonNulls
        .where((strip) => strip.isVisibleAt(path))
        .sortedBy((strip) => strip.priority.index);
    final strip = _isOwnHelp(path) ? null : strips.firstOrNull;
    _last = strip ?? _last;

    final media = MediaQuery.of(context);
    return TweenAnimationBuilder<double>(
      tween: Tween(end: strip == null ? 0 : 1),
      duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
      curve: FbMotion.ease,
      child: widget.child,
      builder: (context, shown, page) {
        final room = EdgeInsets.only(top: shown * _Strip.heightOf(context));
        return Stack(
          children: [
            MediaQuery(
              data: media.copyWith(
                padding: media.padding + room,
                viewPadding: media.viewPadding + room,
              ),
              child: page!,
            ),
            if (_last case final last? when shown > 0)
              Align(
                alignment: Alignment.topCenter,
                child: FractionalTranslation(
                  translation: Offset(0, shown - 1),
                  child: _Strip(last),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _Strip extends ConsumerWidget {
  const _Strip(this.strip);

  final RunningStrip strip;

  /// Below the clock. Together with the clock it is high enough for a thumb.
  static double heightOf(BuildContext context) => math.max(
    36 * math.min(context.textScale, 1.6),
    FbSize.touch - MediaQuery.paddingOf(context).top,
  );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final isEmergency = strip.priority == HomeBannerPriority.sos;
    final fill = isEmergency ? c.sos : c.action;
    final ink = isEmergency ? c.onSos : c.onAction;
    return AnnotatedRegion(
      value: fbSystemBars(
        context,
        darkBehind:
            ThemeData.estimateBrightnessForColor(fill) == Brightness.dark,
      ),
      child: Semantics(
        button: true,
        label: strip.spoken(context.l10n),
        excludeSemantics: true,
        onTap: () => _open(ref),
        child: Material(
          color: fill,
          child: InkWell(
            onTap: () => _open(ref),
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                FbSpace.margin,
                MediaQuery.paddingOf(context).top,
                FbSpace.margin,
                0,
              ),
              child: SizedBox(
                width: double.infinity,
                height: heightOf(context),
                child: MediaQuery.withClampedTextScaling(
                  maxScaleFactor: 1.6,
                  child: Center(
                    child: FbLiveBuilder(
                      every: const Duration(seconds: 1),
                      builder: (context) => Text(
                        strip.label(context.format),
                        maxLines: 1,
                        style: context.type.label.tabular.tinted(ink),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  void _open(WidgetRef ref) =>
      unawaited(ref.read(routerProvider).push<void>(strip.path));
}
