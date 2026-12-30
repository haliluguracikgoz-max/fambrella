import 'dart:math' as math;

import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';

/// A page that is a map without the umbrella above it: a day, a place, a trip. The map
/// fades into the ground under the clock, the arrow floats above it, and a sheet lies on
/// its lower part.
///
/// ```dart
/// FbMapPage.panel(
///   map: (padding) => FbMap(camera: MapAt(at), items: items, padding: padding),
///   panel: FbMapPanel(title: …, bottom: [FbButton(…)], children: […]),
/// )
/// ```
class FbMapPage extends StatefulWidget {
  /// With an [FbMapSheet] that can be pulled. [cover] says how far it is.
  const FbMapPage({
    required this.map,
    required this.sheet,
    required SheetCover this.cover,
    this.trailing,
    this.onBack,
    super.key,
  });

  /// With an [FbMapPanel], which is as high as its content.
  const FbMapPage.panel({
    required this.map,
    required Widget panel,
    this.trailing,
    this.onBack,
    super.key,
  }) : sheet = panel,
       cover = null;

  /// The map with what covers it as its padding. It fills the screen, also behind the
  /// sheet.
  final Widget Function(EdgeInsets padding) map;
  final Widget sheet;
  final SheetCover? cover;

  /// An `FbIconButton.floating` at the other end of the line with the arrow.
  final Widget? trailing;

  /// Instead of simply going back.
  final VoidCallback? onBack;

  static double _arrowAt(BuildContext context) =>
      MediaQuery.paddingOf(context).top + FbSpace.x2;

  /// How high a sheet may be pulled: until 8 below the arrow. As a part of the height,
  /// for [FbMapSheet.sizes]. On a window that is hardly higher than the arrow it goes
  /// behind it, or nobody could read what the sheet says.
  static double highestSheet(BuildContext context) {
    final free = _arrowAt(context) + FbSize.touch + FbSpace.x2;
    return math.max(0.8, 1 - free / MediaQuery.sizeOf(context).height);
  }

  @override
  State<FbMapPage> createState() => _FbMapPageState();
}

class _FbMapPageState extends State<FbMapPage> {
  double _panel = 0;

  @override
  Widget build(BuildContext context) {
    final height = MediaQuery.sizeOf(context).height;
    final line = FbMapPage._arrowAt(context);
    // Nothing the map puts in sight may end up behind the arrow.
    Widget map(double covered) =>
        widget.map(EdgeInsets.only(top: line + FbSize.touch, bottom: covered));

    return AnnotatedRegion(
      value: fbSystemBars(context),
      child: Scaffold(
        backgroundColor: context.colors.ground,
        // The map stays where it is while somebody writes.
        resizeToAvoidBottomInset: false,
        body: Stack(
          fit: StackFit.expand,
          children: [
            if (widget.cover case final cover?)
              ValueListenableBuilder(
                valueListenable: cover.hidesMap,
                builder: (_, isHidden, map) =>
                    IgnorePointer(ignoring: isHidden, child: map),
                child: ValueListenableBuilder(
                  valueListenable: cover,
                  builder: (_, part, _) => map(height * part),
                ),
              )
            else
              map(_panel),
            const Align(alignment: Alignment.topCenter, child: _Veil()),
            if (widget.cover == null)
              Align(
                alignment: Alignment.bottomCenter,
                child: FbMeasured(
                  onHeight: (height) {
                    if (mounted) setState(() => _panel = height);
                  },
                  child: widget.sheet,
                ),
              )
            else
              widget.sheet,
            PositionedDirectional(
              top: line,
              start: FbSpace.margin,
              child: FbIconButton.floating(
                FbIcons.arrowLeft,
                label: context.l10n.coreBack,
                onPressed: widget.onBack ?? () => fbGoBack(context),
              ),
            ),
            if (widget.trailing case final trailing?)
              PositionedDirectional(
                top: line,
                end: FbSpace.margin,
                child: trailing,
              ),
          ],
        ),
      ),
    );
  }
}

/// The name of a street may stand right below the clock. This is the only gradient of
/// the app.
class _Veil extends StatelessWidget {
  const _Veil();

  @override
  Widget build(BuildContext context) {
    final clock = MediaQuery.paddingOf(context).top;
    final ground = context.colors.ground;
    return IgnorePointer(
      child: SizedBox(
        width: double.infinity,
        height: clock + FbSpace.margin,
        child: DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                ground.withValues(alpha: 0.84),
                ground.withValues(alpha: 0.84),
                ground.withValues(alpha: 0),
              ],
              stops: [0, clock / 2 / (clock + FbSpace.margin), 1],
            ),
          ),
        ),
      ),
    );
  }
}

/// A sheet on a map that is as high as what it says, so there is nothing to pull and no
/// handle. When the words are very large they scroll, and [bottom] stays in sight. It goes
/// up with the keyboard.
class FbMapPanel extends StatelessWidget {
  const FbMapPanel({
    required this.children,
    this.title,
    this.bottom = const [],
    super.key,
  });

  final String? title;

  /// Rows and other content. Give them their own [FbSpace.page] margin.
  final List<Widget> children;

  /// What belongs to the button, and the button.
  final List<Widget> bottom;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    return Padding(
      padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: (media.size.height - media.viewInsets.bottom) * 0.82,
        ),
        child: DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: FbRadius.sheetTop,
            boxShadow: [
              BoxShadow(
                color: context.colors.shadow,
                blurRadius: 24,
                offset: const Offset(0, -2),
              ),
            ],
          ),
          child: FbSheetSurface(
            handle: false,
            child: Padding(
              padding: EdgeInsets.only(
                bottom:
                    (media.viewInsets.bottom > 0 ? 0 : media.padding.bottom) +
                    FbSpace.item,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Flexible(
                    child: FbFadingEnd(
                      color: context.colors.card,
                      child: SingleChildScrollView(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (title != null)
                              Padding(
                                padding: const EdgeInsets.fromLTRB(
                                  20,
                                  4,
                                  20,
                                  12,
                                ),
                                child: FbTitle(title!),
                              ),
                            ...children,
                          ],
                        ),
                      ),
                    ),
                  ),
                  ...bottom,
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// How much of a map the sheet on it covers, as a part of the height. It changes when
/// the sheet has come to rest and not while a finger pulls it, so that the map can look
/// at the middle of what is left free. Beyond [most] the map stays as it is, because
/// nobody looks at it then.
class SheetCover extends ValueNotifier<double> {
  SheetCover(this._sheet, {required this.sizes, required this.most})
    : super(most) {
    _sheet.addListener(_follow);
  }

  final DraggableScrollableController _sheet;

  /// Where the sheet can rest.
  final List<double> sizes;
  final double most;

  /// Nothing useful is left of the map. A finger or a screen reader finds nothing there.
  final hidesMap = ValueNotifier(false);

  void _follow() {
    if (sizes.any((size) => (size - _sheet.size).abs() < 0.002)) {
      value = math.min(_sheet.size, most);
      hidesMap.value = _sheet.size > most + 0.002;
    }
  }

  @override
  void dispose() {
    _sheet.removeListener(_follow);
    hidesMap.dispose();
    super.dispose();
  }
}
