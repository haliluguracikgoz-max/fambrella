import 'dart:math' as math;

import 'package:fambrella/features/simple/ui/big_steady.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The lower margin of every large page: above the bar of the system, and never less
/// than drawn.
double bigLowerEdge(BuildContext context) =>
    math.max(36, MediaQuery.paddingOf(context).bottom + FbSpace.item);

/// A page behind one of the tiles: always the same way back, a title, and below it what
/// it is for.
class BigPage extends StatelessWidget {
  const BigPage({
    required this.child,
    this.title,
    this.end,
    this.actions = const [],
    super.key,
  });

  /// Null where the keyboard needs the room.
  final String? title;

  /// Opposite the way back.
  final Widget? end;

  /// Takes the height that is left.
  final Widget child;

  /// `FbButton`s with `tall: true` at the lower edge.
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.colors.ground,
    body: SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            children: [const BigBack(), ?end],
          ),
          if (title case final title?)
            Padding(
              padding: FbSpace.page.copyWith(top: FbSpace.x1, bottom: 11),
              child: FbTitle(title),
            ),
          Expanded(
            child: Padding(
              padding: FbSpace.page.copyWith(
                bottom: actions.isEmpty ? bigLowerEdge(context) : FbSpace.item,
              ),
              child: child,
            ),
          ),
          if (actions.isNotEmpty) BigActions(actions, about: title),
        ],
      ),
    ),
  );
}

/// An arrow alone has to be learnt, so here it carries its word.
class BigBack extends StatelessWidget {
  const BigBack({super.key});

  @override
  Widget build(BuildContext context) => BigLink(
    icon: FbIcons.arrowLeft,
    label: context.l10n.coreBack,
    onTap: () => fbGoBack(context),
  );
}

/// A word that can be tapped, with its sign.
class BigLink extends StatelessWidget {
  const BigLink({
    required this.icon,
    required this.label,
    required this.onTap,
    super.key,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: FbTap(
      onTap: onTap,
      borderRadius: FbRadius.buttonAll,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: FbSpace.page,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            spacing: FbSpace.x2,
            children: [
              Icon(icon, size: 24 * math.min(context.textScale, 1.5)),
              Flexible(child: Text(label, style: context.type.heading)),
            ],
          ),
        ),
      ),
    ),
  );
}

/// The answers at the lower edge of a page.
class BigActions extends StatelessWidget {
  const BigActions(this.actions, {required this.about, super.key});

  final List<Widget> actions;

  /// What they answer.
  final Object? about;

  @override
  Widget build(BuildContext context) => BigSteady(
    about: about,
    child: Padding(
      padding: FbSpace.page.copyWith(bottom: bigLowerEdge(context)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.item,
        children: actions,
      ),
    ),
  );
}
