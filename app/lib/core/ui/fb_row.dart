import 'dart:math' as math;

import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:fambrella/core/ui/fb_beside.dart';
import 'package:fambrella/core/ui/fb_button.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:fambrella/core/ui/fb_linked_text.dart';
import 'package:fambrella/core/ui/fb_switch.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
import 'package:flutter/material.dart';

/// One line of a list: something in front, a title, details below, a value, faces or a
/// control at the end. The height grows with the text; a value and faces go below the
/// words as soon as one line is too short for both.
class FbRow extends StatelessWidget {
  const FbRow({
    required this.title,
    this.icon,
    this.leading,
    this.subtitle,
    this.subtitleColor,
    this.note,
    this.value,
    this.valueColor,
    this.trailing,
    this.onTap,
    this.onLongPress,
    this.arrow = false,
    this.titleColor,
    this.padding = FbSpace.page,
    super.key,
  }) : assert(icon == null || leading == null, 'Use icon or leading');

  final String title;
  final IconData? icon;

  /// Usually an `FbAvatar`. Use [icon] for plain icons.
  final Widget? leading;
  final String? subtitle;
  final Color? subtitleColor;

  /// Below a [subtitle] in a color of its own, what follows from it. Always quiet.
  final String? note;

  /// Short text at the end: "%64", "Açık".
  final String? value;
  final Color? valueColor;

  /// At the end, after [value]. A switch, a tick or another sign always stays on the
  /// line. A [Text] and an [FbAvatarStack] go below the words like a value, and so does
  /// an [FbButton] in large text.
  final Widget? trailing;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;

  /// The small arrow. Only behind a line that reads as a mere statement: "Bugün", "Son 7
  /// günde hepsi alındı". People, things and settings do without, a row is something to
  /// tap anyway.
  final bool arrow;

  final Color? titleColor;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final format = context.format;
    final hasLead = icon != null || leading != null;
    final goesBelow =
        trailing is Text ||
        trailing is FbAvatarStack ||
        trailing is FbButton && context.textScale > 1.15;
    final ends = [
      if (value case final value?)
        FbWholeWords(
          child: Text(
            format.standing(value),
            style: t.caption.tabular.tinted(valueColor ?? c.inkSoft),
          ),
        ),
      if (goesBelow) trailing!,
    ];

    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        FbWholeWords(
          child: Text(
            format.standing(title),
            style: t.body.tinted(titleColor ?? c.ink),
          ),
        ),
        if (subtitle != null) ...[
          const SizedBox(height: 2),
          FbWholeWords(
            child: Text(
              format.standing(subtitle!),
              style: t.caption.tabular.tinted(subtitleColor ?? c.inkSoft),
            ),
          ),
        ],
        if (note case final note?) ...[
          // In the same color two sentences without a full stop would run into one.
          if (subtitleColor == null) const SizedBox(height: FbSpace.x2),
          FbWholeWords(
            child: Text(
              format.standing(note),
              style: t.caption.tabular.tinted(c.inkSoft),
            ),
          ),
        ],
      ],
    );

    return FbTap(
      onTap: onTap,
      onLongPress: onLongPress,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: padding.add(const EdgeInsets.symmetric(vertical: 10)),
          child: Row(
            children: [
              if (icon != null)
                Icon(icon, color: titleColor ?? c.ink)
              else
                ?leading,
              if (hasLead) SizedBox(width: icon != null ? 16 : 12),
              Expanded(
                child: FbBeside(
                  words: words,
                  end: ends.length > 1
                      ? Wrap(
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 12,
                          runSpacing: 2,
                          children: ends,
                        )
                      : ends.firstOrNull,
                ),
              ),
              if (trailing != null && !goesBelow) ...[
                const SizedBox(width: 12),
                trailing!,
              ],
              if (arrow) const _Arrow(),
            ],
          ),
        ),
      ),
    );
  }
}

/// Its ink ends at the margin, as everything at the end of a line does.
class _Arrow extends StatelessWidget {
  const _Arrow();

  static const _size = 16.0;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsetsDirectional.only(start: 6),
    child: SizedBox(
      width: _size - 4,
      height: _size,
      child: OverflowBox(
        maxWidth: _size,
        alignment: AlignmentDirectional.centerStart,
        child: Icon(
          FbIcons.caretRight,
          size: _size,
          color: context.colors.inkSoft,
        ),
      ),
    ),
  );
}

/// A row with a switch. The whole row can be tapped.
class FbSwitchRow extends StatelessWidget {
  const FbSwitchRow({
    required this.title,
    required this.value,
    required this.onChanged,
    this.icon,
    this.leading,
    this.subtitle,
    this.note,
    this.titleColor,
    this.padding = FbSpace.page,
    super.key,
  });

  final String title;
  final bool value;

  /// Null shows the switch as locked.
  final ValueChanged<bool>? onChanged;
  final IconData? icon;
  final Widget? leading;
  final String? subtitle;

  /// Below the [subtitle], what else changes with the switch.
  final String? note;
  final Color? titleColor;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      toggled: value,
      enabled: onChanged != null,
      child: FbRow(
        title: title,
        titleColor: titleColor,
        subtitle: subtitle,
        note: note,
        icon: icon,
        leading: leading,
        padding: padding,
        onTap: onChanged == null ? null : () => onChanged!(!value),
        trailing: ExcludeSemantics(
          child: FbSwitch(value: value, onChanged: onChanged),
        ),
      ),
    ),
  );
}

/// One of several choices, exactly one of them is on. They stand below each other
/// without lines, in a plain column.
class FbChoiceRow extends StatelessWidget {
  const FbChoiceRow({
    required this.title,
    required this.selected,
    required this.onTap,
    this.leading,
    this.subtitle,
    this.padding = FbSpace.page,
    super.key,
  });

  final String title;
  final bool selected;
  final VoidCallback? onTap;

  /// A face, when people are to choose from. The mark then stands at the end.
  final Widget? leading;

  /// What the choice means.
  final String? subtitle;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      child: leading == null ? _withRing(context) : _withFace(context),
    ),
  );

  Widget _withRing(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    return FbTap(
      onTap: onTap,
      child: Padding(
        padding: padding.add(const EdgeInsets.symmetric(vertical: 12)),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: FbSpace.x4,
          children: [
            _OnFirstLine(
              style: t.body,
              child: FbRadioMark(value: selected),
            ),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 2,
                children: [
                  FbWholeWords(child: Text(title, style: t.body)),
                  if (subtitle != null)
                    FbWholeWords(
                      child: Text(
                        subtitle!,
                        style: t.caption.tinted(c.inkSoft),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _withFace(BuildContext context) => FbRow(
    title: title,
    subtitle: subtitle,
    leading: leading,
    padding: padding,
    onTap: onTap,
    trailing: FbRadioMark(value: selected),
  );
}

/// What something means, point by point: a sign and a sentence each.
class FbPoints extends StatelessWidget {
  const FbPoints(
    this.points, {
    this.links = const {},
    this.padding = FbSpace.page,
    super.key,
  });

  final List<(IconData, String)> points;

  /// What a link in a sentence does, by the name of its tag, see [LinkedText].
  final Map<String, VoidCallback> links;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final style = context.type.body;
    return Padding(
      padding: padding,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        spacing: FbSpace.item,
        children: [
          for (final (icon, words) in points)
            MergeSemantics(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: FbSpace.x4,
                children: [
                  _OnFirstLine(style: style, child: Icon(icon)),
                  Expanded(
                    child: FbWholeWords(
                      child: LinkedText(words, links: links, style: style),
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

/// A sign in front of words that may take several lines: it stays with the first.
class _OnFirstLine extends StatelessWidget {
  const _OnFirstLine({required this.style, required this.child});

  final TextStyle style;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final line =
        MediaQuery.textScalerOf(context).scale(style.fontSize!) * style.height!;
    return SizedBox(
      width: FbSize.icon,
      height: math.max(line, FbSize.icon),
      child: Center(child: child),
    );
  }
}

/// Rows that belong together: a quiet title, hairlines between the rows, and
/// space around. No box.
class FbGroup extends StatelessWidget {
  const FbGroup({
    required this.children,
    this.title,
    this.footer,
    this.indent = 60,
    super.key,
  });

  /// For rows with an avatar in front: hairlines start at the names.
  const FbGroup.people({
    required this.children,
    this.title,
    this.footer,
    super.key,
  }) : indent = 76;

  /// For rows without anything in front.
  const FbGroup.plain({
    required this.children,
    this.title,
    this.footer,
    super.key,
  }) : indent = FbSpace.margin;

  final List<Widget> children;
  final String? title;

  /// One sentence of explanation below the rows.
  final String? footer;

  /// Where the hairlines start.
  final double indent;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (title != null)
          Padding(
            padding: FbSpace.page.copyWith(bottom: 4),
            child: Semantics(
              header: true,
              child: Text(title!, style: t.caption.tinted(c.inkSoft)),
            ),
          ),
        for (final (i, child) in children.indexed) ...[
          if (i > 0) FbHairline(indent: indent),
          child,
        ],
        if (footer != null)
          Padding(
            padding: FbSpace.page.copyWith(top: 8),
            child: FbWholeWords(
              child: Text(footer!, style: t.caption.tinted(c.inkSoft)),
            ),
          ),
      ],
    );
  }
}

class FbHairline extends StatelessWidget {
  const FbHairline({this.indent = 0, super.key});

  final double indent;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsetsDirectional.only(start: indent),
    child: SizedBox(
      width: double.infinity,
      height: FbSize.hairline,
      child: ColoredBox(color: context.colors.line),
    ),
  );
}
