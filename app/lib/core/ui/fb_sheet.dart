import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_button.dart';
import 'package:fambrella/core/ui/fb_fading_end.dart';
import 'package:fambrella/core/ui/fb_head.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

/// Opens a sheet from the bottom. Put an [FbSheet] inside.
Future<T?> showFbSheet<T>(
  BuildContext context, {
  required WidgetBuilder builder,
  bool dismissible = true,
}) => Navigator.of(
  context,
  rootNavigator: true,
).push(_sheetRoute<T>(context, builder: builder, dismissible: dismissible));

/// Closes the sheet that [context] stands on, and nothing else. After waiting for the
/// server something may lie above it by now, for example the own SOS, and
/// `Navigator.pop` would close that.
void closeFbSheet(BuildContext context, [Object? result]) {
  final sheet = ModalRoute.of(context);
  if (sheet == null || !sheet.isActive) return;
  final navigator = Navigator.of(context);
  if (sheet.isCurrent) {
    navigator.pop(result);
  } else {
    navigator.removeRoute(sheet, result);
  }
}

ModalBottomSheetRoute<T> _sheetRoute<T>(
  BuildContext context, {
  required WidgetBuilder builder,
  bool dismissible = true,
  RouteSettings? settings,
}) => ModalBottomSheetRoute<T>(
  settings: settings,
  isScrollControlled: true,
  isDismissible: dismissible,
  enableDrag: dismissible,
  useSafeArea: true,
  backgroundColor: Colors.transparent,
  elevation: 0,
  modalBarrierColor: FbColors.light.ink.withValues(alpha: 0.44),
  barrierLabel: context.l10n.coreClose,
  sheetAnimationStyle: AnimationStyle(
    duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
    reverseDuration: context.reduceMotion ? Duration.zero : FbMotion.fast,
  ),
  builder: builder,
);

/// A sheet with an address, for a route:
/// `GoRoute(path: '/emergency', pageBuilder: (_, _) => FbSheetPage(child: ...))`.
class FbSheetPage<T> extends Page<T> {
  const FbSheetPage({required this.child, super.key});

  final Widget child;

  @override
  Route<T> createRoute(BuildContext context) =>
      _sheetRoute<T>(context, settings: this, builder: (_) => child);
}

/// The surface of a sheet: handle, title, content and buttons. Grows with its
/// content, scrolls when there is too much, and stays above the keyboard.
class FbSheet extends StatelessWidget {
  const FbSheet({
    required this.children,
    this.title,
    this.message,
    this.face,
    this.actions = const [],
    this.handle = true,
    super.key,
  });

  final String? title;
  final String? message;

  /// Beside the title: the avatar of the person it is about, [FbHead.faceSize].
  final Widget? face;

  /// Rows and other content. Give them their own [FbSpace.page] margin.
  final List<Widget> children;

  /// Buttons at the end, below each other. The primary one first.
  final List<Widget> actions;
  final bool handle;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final hasHead = title != null || message != null;
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    final bottom = keyboard > 0
        ? keyboard
        : MediaQuery.paddingOf(context).bottom;
    return FbSheetSurface(
      handle: handle,
      child: Padding(
        // The last button stands where it stands on a page.
        padding: EdgeInsets.only(bottom: bottom + 12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Flexible(
              child: FbFadingEnd(
                color: c.card,
                child: SingleChildScrollView(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (hasHead)
                        Padding(
                          padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
                          child: FbHead(
                            title: title,
                            subtitle: message,
                            face: face,
                          ),
                        ),
                      if (hasHead && children.isNotEmpty)
                        const SizedBox(height: 12),
                      ...children,
                    ],
                  ),
                ),
              ),
            ),
            if (actions.isNotEmpty) ...[
              const SizedBox(height: 24),
              for (final (i, action) in actions.indexed)
                Padding(
                  padding: EdgeInsets.fromLTRB(20, i == 0 ? 0 : 8, 20, 0),
                  child: action,
                ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Only the white shape with the round top and the handle.
class FbSheetSurface extends StatelessWidget {
  const FbSheetSurface({required this.child, this.handle = true, super.key});

  final Widget child;
  final bool handle;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Material(
      color: c.card,
      borderRadius: FbRadius.sheetTop,
      clipBehavior: Clip.antiAlias,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(height: 20, child: handle ? const FbHandle() : null),
          Flexible(child: child),
        ],
      ),
    );
  }
}

class FbHandle extends StatelessWidget {
  const FbHandle({this.color, super.key});

  /// On something else than `card`.
  final Color? color;

  @override
  Widget build(BuildContext context) => Center(
    child: Container(
      width: 36,
      height: 4,
      decoration: BoxDecoration(
        color:
            color ??
            (context.colors.isDark
                ? const Color(0xFF3A4763)
                : const Color(0xFFD2D8E3)),
        borderRadius: const BorderRadius.all(Radius.circular(2)),
      ),
    ),
  );
}

/// Asks before something that cannot be undone. The button says what happens.
Future<bool> confirmFb(
  BuildContext context, {
  required String title,
  required String action,
  String? message,
  String? cancel,
  bool destructive = false,
  bool emergency = false,
}) async {
  final result = await showFbSheet<bool>(
    context,
    builder: (context) {
      void close({required bool result}) => Navigator.of(context).pop(result);
      return FbSheet(
        title: title,
        message: message,
        actions: [
          if (emergency)
            FbButton.emergency(action, onPressed: () => close(result: true))
          else if (destructive)
            FbButton.destructive(
              action,
              outlined: true,
              expand: true,
              onPressed: () => close(result: true),
            )
          else
            FbButton(action, onPressed: () => close(result: true)),
          FbButton.quiet(
            cancel ?? context.l10n.coreCancel,
            expand: true,
            onPressed: () => close(result: false),
          ),
        ],
        children: const [],
      );
    },
  );
  return result ?? false;
}

/// A sheet that lies on the map and can be pulled up. Sizes are parts of the screen
/// height, smallest first.
class FbMapSheet extends StatefulWidget {
  const FbMapSheet({
    required this.slivers,
    this.sizes = const [0.2, 0.5, 0.92],
    this.initial,
    this.controller,
    this.header,
    this.headerAt = 20,
    this.beginsWithSun = false,
    this.about,
    this.end = 16,
    super.key,
  });

  final List<Widget> slivers;
  final List<double> sizes;
  final double? initial;
  final DraggableScrollableController? controller;

  /// Stays at the top while the rest scrolls.
  final Widget? header;

  /// How far below the edge of the sheet [header] begins. A button at the end of its
  /// first line is higher than the words and needs some of the room of the handle: 16.
  final double headerAt;

  /// The [header] begins with yellow, so the sheet does as well, up to its edge.
  final bool beginsWithSun;

  /// What the sheet speaks of. With something else it begins at the top again.
  final Object? about;

  /// Below the last of the [slivers].
  final double end;

  @override
  State<FbMapSheet> createState() => _FbMapSheetState();
}

class _FbMapSheetState extends State<FbMapSheet> {
  /// Where it can rest on its way. It has to stay the same list as long as it says the
  /// same: with a new one the sheet slips away from the finger that holds it.
  late List<double> _between = _betweenOf(widget.sizes);

  static List<double> _betweenOf(List<double> sizes) =>
      sizes.length > 2 ? sizes.sublist(1, sizes.length - 1) : const [];

  @override
  void didUpdateWidget(FbMapSheet oldWidget) {
    super.didUpdateWidget(oldWidget);
    final between = _betweenOf(widget.sizes);
    if (!listEquals(between, _between)) _between = between;
  }

  @override
  Widget build(BuildContext context) => DraggableScrollableSheet(
    controller: widget.controller,
    minChildSize: widget.sizes.first,
    maxChildSize: widget.sizes.last,
    initialChildSize: widget.initial ?? widget.sizes.first,
    snap: true,
    snapSizes: _between,
    snapAnimationDuration: FbMotion.fast,
    builder: (context, scroll) => DecoratedBox(
      decoration: BoxDecoration(
        color: context.colors.card,
        borderRadius: FbRadius.sheetTop,
        boxShadow: [
          BoxShadow(
            color: context.colors.shadow,
            blurRadius: 24,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: FbRadius.sheetTop,
        child: CustomScrollView(
          key: ValueKey(widget.about),
          controller: scroll,
          slivers: [
            PinnedHeaderSliver(
              child: ColoredBox(
                color: context.colors.card,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      height: widget.headerAt,
                      padding: EdgeInsets.only(top: 20 - widget.headerAt),
                      color: widget.beginsWithSun ? context.colors.sun : null,
                      child: FbHandle(
                        color: widget.beginsWithSun
                            ? context.colors.onSun
                            : null,
                      ),
                    ),
                    ?widget.header,
                  ],
                ),
              ),
            ),
            ...widget.slivers,
            SliverPadding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.paddingOf(context).bottom + widget.end,
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
