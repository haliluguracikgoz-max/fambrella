import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:fambrella/core/ui/fb_switch.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:flutter/material.dart';

/// One line of a list: something in front, a title, details below, a value or a
/// control at the end. The height grows with the text.
class FbRow extends StatelessWidget {
  const FbRow({
    required this.title,
    this.icon,
    this.leading,
    this.subtitle,
    this.subtitleColor,
    this.value,
    this.trailing,
    this.onTap,
    this.onLongPress,
    this.chevron,
    this.strong = false,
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

  /// Short text at the end: "%64", "Açık".
  final String? value;

  /// A control or sign at the end, after [value].
  final Widget? trailing;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;

  /// The small arrow. By default shown when the row leads somewhere and has no
  /// other control.
  final bool? chevron;

  /// The title as a name: semibold. For people and objects, not for settings.
  final bool strong;
  final Color? titleColor;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final large = context.textScale > 1.4;
    final hasLead = icon != null || leading != null;
    final showChevron = chevron ?? (onTap != null && trailing == null);

    final valueText = value == null
        ? null
        : Text(
            value!,
            style: t.caption.tabular.tinted(c.inkSoft),
            textAlign: large ? TextAlign.start : TextAlign.end,
          );

    final texts = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          title,
          style: (strong ? t.label : t.body).tinted(titleColor ?? c.ink),
        ),
        if (subtitle != null) ...[
          const SizedBox(height: 2),
          Text(
            subtitle!,
            style: t.caption.tabular.tinted(subtitleColor ?? c.inkSoft),
          ),
        ],
        if (large && valueText != null) ...[
          const SizedBox(height: 2),
          valueText,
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
              Expanded(child: texts),
              if (!large && valueText != null) ...[
                const SizedBox(width: 12),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 160),
                  child: valueText,
                ),
              ],
              if (trailing != null) ...[const SizedBox(width: 12), trailing!],
              if (showChevron) ...[
                const SizedBox(width: 6),
                Icon(FbIcons.caretRight, size: 16, color: c.inkSoft),
              ],
            ],
          ),
        ),
      ),
    );
  }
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
    this.strong = false,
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
  final bool strong;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      toggled: value,
      enabled: onChanged != null,
      child: FbRow(
        title: title,
        subtitle: subtitle,
        icon: icon,
        leading: leading,
        strong: strong,
        chevron: false,
        padding: padding,
        onTap: onChanged == null ? null : () => onChanged!(!value),
        trailing: ExcludeSemantics(
          child: FbSwitch(value: value, onChanged: onChanged),
        ),
      ),
    ),
  );
}

/// One of several choices, with a check mark on the current one.
class FbChoiceRow extends StatelessWidget {
  const FbChoiceRow({
    required this.title,
    required this.selected,
    required this.onTap,
    this.icon,
    this.leading,
    this.subtitle,
    this.padding = FbSpace.page,
    super.key,
  });

  final String title;
  final bool selected;
  final VoidCallback? onTap;
  final IconData? icon;
  final Widget? leading;
  final String? subtitle;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      child: FbRow(
        title: title,
        subtitle: subtitle,
        icon: icon,
        leading: leading,
        chevron: false,
        padding: padding,
        onTap: onTap,
        trailing: SizedBox.square(
          dimension: FbSize.icon,
          child: AnimatedOpacity(
            opacity: selected ? 1 : 0,
            duration: FbMotion.fast,
            child: Icon(FbIcons.check, color: context.colors.rain),
          ),
        ),
      ),
    ),
  );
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
            child: Text(footer!, style: t.caption.tinted(c.inkSoft)),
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
      height: FbSize.hairline,
      child: ColoredBox(color: context.colors.line),
    ),
  );
}
