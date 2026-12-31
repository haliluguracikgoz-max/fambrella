import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What a tile is filled with. Of all tiles on a page one is [main] and one [emergency]
/// at most.
enum BigTone {
  plain,
  main,
  emergency;

  /// The surface, and what stands on it.
  (Color, Color) colors(FbColors c) => switch (this) {
    plain => (c.card, c.ink),
    main => (c.action, c.onAction),
    emergency => (c.sos, c.onSos),
  };
}

/// The surface of everything large that can be pressed.
class BigCard extends StatelessWidget {
  const BigCard({
    required this.onTap,
    required this.child,
    this.tone = BigTone.plain,
    super.key,
  });

  final VoidCallback? onTap;
  final BigTone tone;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (fill, ink) = tone.colors(c);
    final isPlain = tone == BigTone.plain;
    return Semantics(
      container: true,
      button: true,
      child: FbTap(
        onTap: onTap,
        color: fill,
        borderRadius: FbRadius.cardAll,
        side: isPlain ? BorderSide(color: c.line) : BorderSide.none,
        pressedColor: isPlain ? null : ink.withValues(alpha: 0.14),
        child: child,
      ),
    );
  }
}

/// One of the large buttons: a sign, a word, and at its end what is new.
class BigTile extends StatelessWidget {
  const BigTile({
    required this.label,
    required this.onTap,
    this.icon,
    this.trail,
    this.line,
    this.tone = BigTone.plain,
    super.key,
  });

  final IconData? icon;
  final String label;
  final VoidCallback? onTap;
  final Widget? trail;
  final String? line;
  final BigTone tone;

  @override
  Widget build(BuildContext context) => BigCard(
    onTap: onTap,
    tone: tone,
    child: BigTileWords(
      icon: icon,
      label: label,
      trail: trail,
      line: line,
      color: tone.colors(context.colors).$2,
    ),
  );
}

/// What stands on a [BigTile]. In large text [trail] moves below the word.
class BigTileWords extends StatelessWidget {
  const BigTileWords({
    required this.label,
    required this.color,
    this.icon,
    this.trail,
    this.line,
    super.key,
  });

  final IconData? icon;
  final String label;
  final Color color;
  final Widget? trail;

  /// Always below the word.
  final String? line;

  @override
  Widget build(BuildContext context) {
    final t = context.type;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
      child: Row(
        spacing: 20,
        children: [
          if (icon != null) Icon(icon, size: 40, color: color),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                FbBeside(
                  below: FbSpace.x1,
                  words: FbWholeWords(
                    child: Text(label, style: t.title.tinted(color)),
                  ),
                  end: trail,
                ),
                if (line case final line?)
                  FbWholeWords(
                    child: Text(
                      line,
                      style: t.heading
                          .copyWith(fontWeight: FontWeight.w500)
                          .tinted(color),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Quiet words below the name on a [BigFaceTile].
class BigFaceLine extends StatelessWidget {
  const BigFaceLine(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) => FbWholeWords(
    child: Text(
      text,
      style: context.type.heading
          .copyWith(fontWeight: FontWeight.w400)
          .tinted(context.colors.inkSoft),
    ),
  );
}

/// Somebody with a face: the whole tile calls them, or opens what they wrote.
class BigFaceTile extends StatelessWidget {
  const BigFaceTile({
    required this.face,
    required this.name,
    required this.onTap,
    this.line,
    this.end,
    super.key,
  });

  /// 64 wide.
  final Widget face;
  final String name;
  final Widget? line;
  final Widget? end;
  final VoidCallback onTap;

  static const _start = 20.0;
  static const _gap = 16.0;
  static const _end = 22.0;

  /// Whether every word of [name] has room between the face and an [end] of this width.
  static bool hasRoomBeside(BuildContext context, String name, double end) {
    final room =
        MediaQuery.sizeOf(context).width -
        2 * FbSpace.margin -
        (_start + 64 + _gap + _gap + end + _end);
    return name
        .split(' ')
        .every((word) => widthOf(context, word, context.type.title) <= room);
  }

  @override
  Widget build(BuildContext context) => BigCard(
    onTap: onTap,
    child: Padding(
      padding: EdgeInsetsDirectional.only(
        start: _start,
        // Words alone may come closer to the edge than a sign.
        end: end == null ? 10 : _end,
        top: 12,
        bottom: 12,
      ),
      child: Row(
        spacing: _gap,
        children: [
          ExcludeSemantics(child: face),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                FbWholeWords(child: Text(name, style: context.type.title)),
                ?line,
              ],
            ),
          ),
          ?end,
        ],
      ),
    ),
  );
}

/// "2 yeni" or "21:00" at the end of a tile. Only one of them is lit.
class BigNews extends StatelessWidget {
  const BigNews(this.text, {this.isLit = false, super.key});

  final String text;
  final bool isLit;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final words = Text(
      text,
      style: context.type.heading
          .copyWith(fontWeight: isLit ? FontWeight.w600 : FontWeight.w500)
          .tabular
          .tinted(isLit ? c.onSun : c.ink),
    );
    if (!isLit) return words;
    return DecoratedBox(
      decoration: BoxDecoration(color: c.sun, borderRadius: FbRadius.fieldAll),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        child: words,
      ),
    );
  }
}
