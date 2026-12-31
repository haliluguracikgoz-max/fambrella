import 'dart:math' as math;

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

/// The picture that the pages of the own SOS and of the siren share: what is true, below
/// it something round with the family above it, and everything else where the thumb is.
///
/// The round thing stands at the same height of the screen whatever comes above or below
/// it, because a finger may still lie on it when one page becomes the next.
class RoundStage extends StatelessWidget {
  const RoundStage({
    required this.title,
    required this.line,
    required this.people,
    required this.disc,
    this.middle = 0.482,
    this.note,
    this.onFace,
    this.onMore,
    this.hasBar = false,
    this.onBack,
    this.action,
    this.foot,
    this.buttons = const [],
    super.key,
  });

  final String title;
  final String line;
  final List<FbShelterPerson> people;

  /// Round, [FbShelter.size] in diameter.
  final Widget disc;

  /// Where the middle of [disc] stands, as a part of the height of the screen. It gives
  /// way when there is no room: first upwards, then it becomes smaller.
  final double middle;

  /// One sentence below the picture.
  final String? note;
  final ValueChanged<FbShelterPerson>? onFace;

  /// Of a large family the last circle only counts the others.
  final VoidCallback? onMore;

  /// Keeps the place of the bar while there is nothing in it, so that nothing moves.
  final bool hasBar;

  /// Shows a way back at the top.
  final VoidCallback? onBack;

  /// At the end of the bar.
  final Widget? action;

  /// From edge to edge at the bottom of the page, and part of what scrolls. It pushes
  /// the picture up when it is tall.
  final Widget? foot;

  /// Always in reach.
  final List<Widget> buttons;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    Widget fading(String text, Widget child) => AnimatedSwitcher(
      duration: FbMotion.fast,
      child: KeyedSubtree(key: ValueKey(text), child: child),
    );
    Widget words(String text, TextStyle style) => fading(
      text,
      Align(
        heightFactor: 1,
        child: FbWholeWords(
          balanced: true,
          child: Text(text, textAlign: TextAlign.center, style: style),
        ),
      ),
    );

    final hasBar = this.hasBar || onBack != null || action != null;
    final screen = MediaQuery.sizeOf(context).height;
    final stage = _Stage(
      middle: screen * middle - MediaQuery.paddingOf(context).top,
      head: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (hasBar)
            SizedBox(
              height: 56,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Row(
                  children: [
                    if (onBack != null)
                      FbIconButton(
                        FbIcons.arrowLeft,
                        label: context.l10n.coreBack,
                        onPressed: onBack!,
                      ),
                    const Spacer(),
                    ?action,
                  ],
                ),
              ),
            ),
          Padding(
            padding: EdgeInsets.fromLTRB(20, hasBar ? 0 : 28, 20, 0),
            child: Column(
              spacing: 4,
              children: [
                fading(
                  title,
                  Semantics(
                    liveRegion: true,
                    // Large enough at one and a half times, and below it stands what
                    // matters more.
                    child: MediaQuery.withClampedTextScaling(
                      maxScaleFactor: 1.5,
                      child: FbTitle(title, centered: true),
                    ),
                  ),
                ),
                words(line, t.body.tinted(c.inkSoft).tabular),
              ],
            ),
          ),
        ],
      ),
      picture: FbShelter(
        people: people,
        onTap: onFace,
        onMore: onMore,
        child: disc,
      ),
      note: foot != null && note == null
          ? null
          : Padding(
              padding: const EdgeInsets.fromLTRB(40, 4, 40, 12),
              // The place of two lines is always free, so that nothing jumps when there
              // is something to say.
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: 48 * context.textScale),
                child: words(note ?? '', t.body),
              ),
            ),
      // What comes later pushes the picture up softly.
      foot: context.reduceMotion
          ? foot
          : AnimatedSize(
              duration: FbMotion.fast,
              curve: FbMotion.ease,
              alignment: Alignment.topCenter,
              child: foot ?? const SizedBox(width: double.infinity),
            ),
    );

    return AnnotatedRegion(
      value: fbSystemBars(context),
      child: Scaffold(
        backgroundColor: c.ground,
        body: SafeArea(
          child: Column(
            children: [
              Expanded(
                child: CustomScrollView(
                  slivers: [
                    SliverFillRemaining(hasScrollBody: false, child: stage),
                  ],
                ),
              ),
              if (buttons.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
                  child: Column(spacing: 12, children: buttons),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

enum _Part { head, picture, note, foot }

/// Lays the parts of a [RoundStage] out from the middle of the picture.
class _Stage extends SlottedMultiChildRenderObjectWidget<_Part, RenderBox> {
  const _Stage({
    required this.middle,
    required this.head,
    required this.picture,
    required this.note,
    required this.foot,
  });

  /// Of the round thing, from the upper edge.
  final double middle;
  final Widget head;
  final Widget picture;
  final Widget? note;
  final Widget? foot;

  @override
  Iterable<_Part> get slots => _Part.values;

  @override
  Widget? childForSlot(_Part slot) => switch (slot) {
    _Part.head => head,
    _Part.picture => picture,
    _Part.note => note,
    _Part.foot => foot,
  };

  @override
  SlottedContainerRenderObjectMixin<_Part, RenderBox> createRenderObject(
    BuildContext context,
  ) => _RenderStage(middle);

  @override
  void updateRenderObject(BuildContext context, _RenderStage renderObject) =>
      renderObject.middle = middle;
}

class _RenderStage extends RenderBox
    with SlottedContainerRenderObjectMixin<_Part, RenderBox> {
  _RenderStage(this._middle);

  double _middle;
  set middle(double value) {
    if (value == _middle) return;
    _middle = value;
    markNeedsLayout();
  }

  /// Between the words and the topmost face, which has some air of its own.
  static const _gap = 8.0;

  /// The picture shrinks until the round thing is 160 wide. Then the page scrolls.
  static const _smallest = FbShelter.height * 160 / FbShelter.size;

  /// All but the picture.
  Iterable<RenderBox> get _others => [
    for (final part in _Part.values)
      if (part != _Part.picture) ?childForSlot(part),
  ];

  @override
  double computeMinIntrinsicHeight(double width) =>
      computeMaxIntrinsicHeight(width);

  @override
  double computeMaxIntrinsicHeight(double width) => _others.fold(
    _gap + _smallest,
    (sum, child) => sum + child.getMaxIntrinsicHeight(width),
  );

  @override
  void performLayout() {
    final width = constraints.maxWidth;
    double heightOf(_Part part) {
      final child = childForSlot(part);
      child?.layout(
        BoxConstraints.tightFor(width: width),
        parentUsesSize: true,
      );
      return child?.size.height ?? 0;
    }

    void place(_Part part, double x, double y) {
      final data = childForSlot(part)?.parentData as BoxParentData?;
      data?.offset = Offset(x, y);
    }

    final top = heightOf(_Part.head) + _gap;
    final note = heightOf(_Part.note);
    final foot = heightOf(_Part.foot);
    size = constraints.constrain(
      Size(width, top + FbShelter.height + note + foot),
    );
    final room = size.height - top - note - foot;
    final picture = childForSlot(_Part.picture)!
      ..layout(
        BoxConstraints(
          maxWidth: width,
          maxHeight: room.clamp(_smallest, FbShelter.height),
        ),
        parentUsesSize: true,
      );
    final height = picture.size.height;
    final above = FbShelter.above * height / FbShelter.height;
    final y = math.max(top, math.min(_middle - above, top + room - height));

    place(_Part.head, 0, 0);
    place(_Part.picture, (width - picture.size.width) / 2, y);
    place(_Part.note, 0, y + height);
    place(_Part.foot, 0, size.height - foot);
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    for (final child in children) {
      final data = child.parentData! as BoxParentData;
      context.paintChild(child, offset + data.offset);
    }
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) =>
      children.toList().reversed.any((child) {
        final data = child.parentData! as BoxParentData;
        return result.addWithPaintOffset(
          offset: data.offset,
          position: position,
          hitTest: (result, inside) => child.hitTest(result, position: inside),
        );
      });
}

/// What stands in the round thing when it is a button: a sign and a word below it.
class DiscWords extends StatelessWidget {
  const DiscWords(
    this.icon,
    this.text, {
    this.size = 56,
    this.color,
    super.key,
  });

  final IconData icon;
  final String text;

  /// Of the icon.
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final color = this.color ?? context.colors.onAction;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24),
      child: MediaQuery.withClampedTextScaling(
        maxScaleFactor: 1.3,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          spacing: 2,
          children: [
            Icon(icon, size: size, color: color),
            Text(
              text,
              textAlign: TextAlign.center,
              style: context.type.heading.tinted(color),
            ),
          ],
        ),
      ),
    );
  }
}

/// The time since the call for help, in the place where the button was. It is no button
/// any more, so it has lost its fill. The ring breathes, slower than once a second.
class RunningDisc extends StatefulWidget {
  const RunningDisc({required this.since, required this.label, super.key});

  final Duration since;

  /// What is running: "SOS açık".
  final String label;

  @override
  State<RunningDisc> createState() => _RunningDiscState();
}

class _RunningDiscState extends State<RunningDisc>
    with SingleTickerProviderStateMixin {
  late final _breath = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (context.reduceMotion) {
      _breath
        ..stop()
        ..value = 0;
    } else if (!_breath.isAnimating) {
      _breath.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _breath.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final format = context.format;
    // Whole seconds that have passed, never one too many.
    final passed = Duration(seconds: widget.since.inSeconds);
    final label = math.max(
      1.0,
      scaleThatFits(
        context,
        [widget.label],
        style: t.label,
        width: FbShelter.size - 2 * 24 - 8,
      ),
    );
    return Semantics(
      container: true,
      label: widget.label,
      value: format.spokenDuration(passed),
      excludeSemantics: true,
      child: AnimatedBuilder(
        animation: _breath,
        builder: (context, child) => Container(
          width: FbShelter.size,
          height: FbShelter.size,
          padding: const EdgeInsets.symmetric(horizontal: 24),
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: c.sosSoft,
            border: Border.all(
              color: c.sos.withValues(
                alpha: 1 - 0.6 * Curves.easeInOut.transform(_breath.value),
              ),
              width: 4,
            ),
          ),
          child: child,
        ),
        child: MediaQuery.withNoTextScaling(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            spacing: 2,
            children: [
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  format.countdown(passed),
                  style: t.display
                      .copyWith(
                        fontSize: 64,
                        height: 68 / 64,
                        fontWeight: FontWeight.w600,
                        letterSpacing: -1.5,
                      )
                      .tabular
                      .tinted(c.sosText),
                ),
              ),
              // It grows with large text up to the edge of the ring.
              Text(
                widget.label,
                textScaler: TextScaler.linear(label),
                style: t.label.tinted(c.sosText),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
