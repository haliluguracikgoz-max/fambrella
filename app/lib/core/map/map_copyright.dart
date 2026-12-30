import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/core/map/map_scene.dart';
import 'package:fambrella/core/map/map_view.dart';
import 'package:fambrella/core/open_outside.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Whose streets these are. The licence asks for it on every map, so every map brings it
/// along: just above the sheet, at the edge where one begins to read.
///
/// It lies above the streets and below every face, so it makes room when one comes by.
class MapCopyright extends ConsumerWidget {
  const MapCopyright(
    this.scene, {
    required this.view,
    required this.padding,
    required this.isSmall,
    super.key,
  });

  final MapScene scene;

  /// What the map shows right now.
  final MapView view;
  final EdgeInsets padding;

  /// On a small map inside a page it can only be read: a tap there means the map.
  final bool isSmall;

  /// Where a tap leads.
  static final page = Uri.https('www.openstreetmap.org', '/copyright');

  static const _words = '© OpenStreetMap';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final style = context.type.caption.copyWith(
      fontSize: 12,
      fontWeight: FontWeight.w400,
      color: c.inkSoft,
      // Without a page around the map Flutter would underline it.
      decoration: TextDecoration.none,
    );
    // It has to be there, not to be large.
    final scaler = MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.3);
    final text = TextPainter(
      text: TextSpan(text: _words, style: style),
      textDirection: TextDirection.ltr,
      textScaler: scaler,
    )..layout();
    final size = Size(text.width + 16, text.height + 4);
    text.dispose();

    final side = isSmall ? FbSpace.x2 : FbSpace.margin - FbSpace.x2;
    final below = padding.bottom > 0 || isSmall ? FbSpace.x2 : FbSpace.margin;
    // The map itself is always laid out from left to right.
    final isAtTheRight =
        WidgetsLocalizations.of(context).textDirection == TextDirection.rtl;
    final pill = Rect.fromLTWH(
      isAtTheRight ? view.size.width - side - size.width : side,
      view.size.height - padding.bottom - below - size.height,
      size.width,
      size.height,
    );
    final isCovered = scene.markers.any((marker) {
      final corner = view.offsetOf(marker.at) - marker.painter.anchor;
      return (corner & marker.painter.size).deflate(8).overlaps(pill);
    });

    final words = Container(
      width: size.width,
      height: size.height,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: c.ground.withValues(alpha: 0.84),
        borderRadius: BorderRadius.circular(size.height / 2),
      ),
      child: Text(_words, style: style, textScaler: scaler, maxLines: 1),
    );
    return AnimatedPositioned(
      duration: MediaQuery.disableAnimationsOf(context)
          ? Duration.zero
          : FbMotion.fast,
      curve: FbMotion.ease,
      left: pill.left,
      width: pill.width,
      bottom: padding.bottom,
      height: math.max(FbSize.touch, below + size.height),
      child: IgnorePointer(
        ignoring: isSmall || isCovered,
        child: AnimatedOpacity(
          opacity: isCovered ? 0 : 1,
          duration: FbMotion.fast,
          child: Semantics(
            link: !isSmall,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: isSmall
                  ? null
                  : () => unawaited(ref.read(openOutsideProvider)(page)),
              child: Padding(
                padding: EdgeInsets.only(bottom: below),
                child: Align(alignment: Alignment.bottomCenter, child: words),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
