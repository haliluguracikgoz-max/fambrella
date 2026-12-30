import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// "Menü": the family on top, below it everything there is, in groups without titles.
/// Every row comes from the module of its feature; its group and its order say where it
/// stands.
class MenuScreen extends ConsumerStatefulWidget {
  const MenuScreen({super.key});

  @override
  ConsumerState<MenuScreen> createState() => _MenuScreenState();
}

class _MenuScreenState extends ConsumerState<MenuScreen> {
  bool _isScrolled = false;

  bool _onScroll(ScrollUpdateNotification notification) {
    final isScrolled = notification.metrics.pixels > 1;
    if (isScrolled != _isScrolled) setState(() => _isScrolled = isScrolled);
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    final entries = [
      for (final module in ref.watch(featureModulesProvider))
        for (final entry in module.menu)
          if (entry.isVisible?.call(ref) ?? true) entry,
    ].sorted((a, b) => a.order.compareTo(b.order));
    final groups = [
      for (final group in MenuGroup.values)
        entries.where((entry) => entry.group == group),
    ].where((rows) => rows.isNotEmpty);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: fbSystemBars(context),
      child: Scaffold(
        backgroundColor: c.ground,
        body: SafeArea(
          bottom: false,
          child: DecoratedBox(
            position: DecorationPosition.foreground,
            decoration: BoxDecoration(
              border: Border(
                top: BorderSide(
                  color: _isScrolled ? c.line : c.line.withValues(alpha: 0),
                ),
              ),
            ),
            child: NotificationListener<ScrollUpdateNotification>(
              onNotification: _onScroll,
              child: SingleChildScrollView(
                padding: const EdgeInsets.only(bottom: FbSpace.x6),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const _FamilyHead(),
                    for (final (i, rows) in groups.indexed) ...[
                      if (i > 0) const SizedBox(height: FbSpace.x6),
                      FbGroup(
                        children: [
                          for (final entry in rows)
                            FbRow(
                              icon: entry.icon,
                              title: entry.label(l10n),
                              value: entry.value?.call(context, ref),
                              valueColor: entry.warns?.call(ref) ?? false
                                  ? c.warn
                                  : null,
                              onTap: () => context.push(entry.path),
                            ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

final _membershipsProvider = Provider.autoDispose<List<Membership>>(
  (ref) => switch (ref.watch(sessionProvider)) {
    SignedIn(:final memberships?) => memberships,
    _ => const [],
  },
);

/// The family on screen and who belongs to it. All of it leads to the people; for
/// somebody in several families the name itself opens the list of them.
class _FamilyHead extends ConsumerWidget {
  const _FamilyHead();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final families = ref.watch(_membershipsProvider);
    final id = ref.watch(activeFamilyProvider);
    final name =
        family?.name ??
        families.firstWhereOrNull((f) => f.familyId == id)?.familyName ??
        '';
    final others = family?.others ?? const [];
    final people = switch (family) {
      // Not known yet. The line keeps its place.
      null => '',
      _ when others.isEmpty => l10n.menuOnlyYou,
      _ => l10n.menuPeople(n: family.active.length),
    };

    return FbTap(
      onTap: () => context.push(Links.family),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: FbSpace.item,
          runSpacing: FbSpace.item,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (families.length > 1)
                  _NameWithArrow(name)
                else
                  Padding(
                    padding: const EdgeInsets.only(top: FbSpace.item),
                    // Only as wide as its words, so that the faces find room beside it.
                    child: Semantics(
                      header: true,
                      child: FbWholeWords(
                        balanced: true,
                        child: Text(name, style: context.type.title),
                      ),
                    ),
                  ),
                Text(
                  people,
                  style: context.type.body.tinted(context.colors.inkSoft),
                ),
              ],
            ),
            if (others.isNotEmpty)
              FbAvatarStack(
                size: 36,
                max: 5,
                people: [
                  for (final member in others)
                    (
                      name: member.name,
                      colorIndex: member.colorIndex,
                      photoUrl: member.photoUrl,
                    ),
                ],
              ),
          ],
        ),
      ),
    );
  }
}

class _NameWithArrow extends StatelessWidget {
  const _NameWithArrow(this.name);

  final String name;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    header: true,
    hint: context.l10n.menuOtherFamily,
    child: FbTap(
      onTap: () => unawaited(_chooseFamily(context)),
      borderRadius: FbRadius.fieldAll,
      child: Padding(
        padding: const EdgeInsets.only(top: FbSpace.item, bottom: 4),
        child: FbWholeWords(
          balanced: true,
          child: Text.rich(
            TextSpan(
              text: context.format.isolate(name),
              children: [fbIconSpan(context, FbIcons.caretDown)],
            ),
            style: context.type.title,
          ),
        ),
      ),
    ),
  );
}

Future<void> _chooseFamily(BuildContext context) => showFbSheet<void>(
  context,
  builder: (_) => Consumer(
    builder: (context, ref, _) {
      final now = ref.watch(activeFamilyProvider);
      return FbSheet(
        title: context.l10n.menuWhichFamily,
        children: [
          for (final family in ref.watch(_membershipsProvider))
            FbChoiceRow(
              title: family.familyName,
              selected: family.familyId == now,
              onTap: () {
                ref.read(activeFamilyProvider.notifier).choose(family.familyId);
                Navigator.of(context).pop();
              },
            ),
        ],
      );
    },
  ),
);
