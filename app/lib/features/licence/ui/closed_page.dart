import 'dart:async';

import 'package:fambrella/features/licence/data/purchase.dart';
import 'package:fambrella/features/licence/ui/desk.dart';
import 'package:fambrella/features/licence/ui/licence_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Neither the free days nor the subscription last any longer: here the app begins now.
/// There is nothing to close, but the way to one's data, to help and out stays open, and
/// so does SOS.
class ClosedPage extends StatelessWidget {
  const ClosedPage(
    this.licence,
    this.desk, {
    required this.purchase,
    super.key,
  });

  final Licence licence;
  final Desk desk;

  /// A payment that is on its way.
  final Purchase? purchase;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    if (purchase case final purchase?) {
      final words = purchase.words(
        l10n,
        isOpen: false,
        isChild: desk.isForChild,
      );
      return _page(
        context,
        title: words.title,
        line: words.line,
        bottom: WaitingCounter(desk, purchase),
      );
    }
    final title = l10n.licenceOffTitle;
    final line = licence.overIn(l10n, context.format, desk.product);
    if (!desk.hasStore) {
      return _page(context, title: title, line: line, bottom: NoStore(desk));
    }
    return PrintPlace(
      print: SmallPrint(desk),
      builder: (context, {inPage, below}) => _page(
        context,
        title: title,
        line: line,
        more: inPage,
        bottom: DeskCounter(desk, print: below),
      ),
    );
  }

  Widget _page(
    BuildContext context, {
    required String title,
    required String line,
    Widget? more,
    Widget? bottom,
  }) => RolledPage(
    bar: const Row(
      children: [_Gear(), Spacer(), SosRing(), SizedBox(width: 10)],
    ),
    bottom: bottom,
    children: [
      FbStepTitle(title, subtitle: line),
      const SizedBox(height: FbSpace.x6),
      _WhatWorks(licence),
      ?more,
    ],
  );
}

class _WhatWorks extends ConsumerWidget {
  const _WhatWorks(this.licence);

  final Licence licence;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final number = ref.watch(emergencyNumberProvider).valueOrNull ?? '112';
    return FbPoints([
      (FbIcons.pause, l10n.licenceStopped),
      (
        FbIcons.siren,
        licence.hasAlarms
            ? l10n.licenceSosWorks
            : l10n.licenceSosClosed(number: context.format.isolate(number)),
      ),
    ]);
  }
}

/// Language, my data, help, leaving the family and signing out.
class _Gear extends StatelessWidget {
  const _Gear({this.color});

  final Color? color;

  @override
  Widget build(BuildContext context) => FbIconButton(
    FbIcons.gearSix,
    label: context.l10n.settingsTitle,
    color: color,
    onPressed: () => unawaited(context.push(Links.settings)),
  );
}

/// The same for somebody with the big buttons: what is, what it needs, one button. Help
/// stays where it always is. In very large letters the button comes first, so that nobody
/// has to scroll for the price.
class BigClosedPage extends ConsumerWidget {
  const BigClosedPage(
    this.licence,
    this.desk, {
    required this.purchase,
    super.key,
  });

  final Licence licence;
  final Desk desk;
  final Purchase? purchase;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final t = context.type;
    final c = context.colors;
    final number = ref.watch(emergencyNumberProvider).valueOrNull ?? '112';
    final large = t.heading.copyWith(fontWeight: FontWeight.w500);
    final sells = purchase == null && desk.hasStore;
    final isHuge = context.textScale >= 1.6;
    final needed = Semantics(
      liveRegion: desk.trouble != null,
      child: _Balanced(desk.trouble ?? desk.product.needed(l10n), large),
    );
    return RolledPage(
      bar: Row(
        children: [
          const SizedBox(width: 16),
          Expanded(child: FbTitle(l10n.licenceOff)),
          _Gear(color: c.inkSoft),
        ],
      ),
      bottom: ref.watch(canCallForHelpProvider)
          ? FbHold(
              label: l10n.simpleHelp,
              isEmergency: true,
              onHeld: () => unawaited(startSos(context, ref)),
              // Whoever cannot hold it finds the large button and the number there.
              onTap: () => context.go(Links.emergency),
              tapLabel: l10n.coreSosSpoken,
              onReleasedEarly: () => context.go(Links.emergency),
              builder: (context, progress, {required isDown}) => _Tile(
                icon: FbIcons.siren,
                title: l10n.simpleHelp,
                line: isDown ? l10n.coreHoldMore : l10n.coreHoldHint(n: 2),
                fill: c.sos,
                ink: c.onSos,
                progress: progress,
              ),
            )
          : FbTap(
              onTap: () => unawaited(ref.read(fbAlertProvider).dialEmergency()),
              borderRadius: FbRadius.cardAll,
              child: _Tile(
                icon: FbIcons.phone,
                title: l10n.sosCall,
                line: context.format.isolate(number),
                fill: c.sos,
                ink: c.onSos,
              ),
            ),
      children: [
        Padding(
          padding: FbSpace.page.copyWith(top: FbSpace.x2),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: FbSpace.item,
            children: [
              if (purchase case final purchase?)
                WaitingWords(desk, purchase, isOpen: false)
              else if (!desk.hasStore)
                NoStore(desk, style: large)
              else ...[
                if (!isHuge)
                  Padding(
                    padding: const EdgeInsets.only(bottom: FbSpace.x2),
                    child: needed,
                  ),
                _BuyTile(desk),
                if (isHuge) needed,
                _Balanced(
                  '${desk.product.bigNote(l10n)} '
                  '${licence.withoutPaying(l10n)}',
                  t.body.tinted(c.inkSoft),
                ),
              ],
              if (!sells) const SizedBox(height: FbSpace.item),
            ],
          ),
        ),
        if (sells) const LegalLinks(isLarge: true),
      ],
    );
  }
}

/// Lines of about the same length, from the start of the page.
class _Balanced extends StatelessWidget {
  const _Balanced(this.text, this.style);

  final String text;
  final TextStyle style;

  @override
  Widget build(BuildContext context) => Align(
    alignment: AlignmentDirectional.topStart,
    heightFactor: 1,
    child: FbWholeWords(balanced: true, child: Text(text, style: style)),
  );
}

/// The one button, with the price as its second line.
class _BuyTile extends StatelessWidget {
  const _BuyTile(this.desk);

  final Desk desk;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    final price = desk.price;
    final asksAgain = price == null && !desk.isAsking;
    return Semantics(
      container: true,
      button: true,
      enabled: asksAgain || price != null && !desk.isBusy,
      child: FbTap(
        onTap: asksAgain
            ? desk.onRetry
            : price == null || desk.isBusy
            ? null
            : desk.onBuy,
        borderRadius: FbRadius.cardAll,
        child: _Tile(
          icon: FbIcons.umbrella,
          title: asksAgain ? l10n.coreRetry : desk.product.buy(l10n),
          line: price == null
              ? asksAgain
                    ? l10n.licenceNoPrice
                    : null
              : desk.product.priceLine(l10n, context.format.isolate(price)),
          fill: c.action,
          ink: c.onAction,
          isBusy: desk.isAsking || desk.isBuying,
        ),
      ),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({
    required this.icon,
    required this.title,
    required this.line,
    required this.fill,
    required this.ink,
    this.isBusy = false,
    this.progress,
  });

  final IconData icon;
  final String title;

  /// Keeps its place while it is not known.
  final String? line;
  final Color fill;
  final Color ink;
  final bool isBusy;

  /// How long it has been held.
  final Animation<double>? progress;

  @override
  Widget build(BuildContext context) {
    final t = context.type;
    final second = t.heading.copyWith(fontWeight: FontWeight.w500).tinted(ink);
    return ClipRRect(
      borderRadius: FbRadius.cardAll,
      child: ColoredBox(
        color: fill,
        child: Stack(
          children: [
            if (progress case final progress?)
              Positioned.fill(
                child: AnimatedBuilder(
                  animation: progress,
                  builder: (context, _) => FractionallySizedBox(
                    alignment: AlignmentDirectional.centerStart,
                    widthFactor: progress.value,
                    child: ColoredBox(color: ink.withValues(alpha: 0.2)),
                  ),
                ),
              ),
            ConstrainedBox(
              constraints: BoxConstraints(
                // What it says needs the height then, not the air around it.
                minHeight: context.textScale < 1.6 ? 132 : 96,
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 24,
                  vertical: 14,
                ),
                child: Row(
                  spacing: 20,
                  children: [
                    SizedBox.square(
                      dimension: 40,
                      child: isBusy
                          ? Center(child: FbSpinner(color: ink, size: 28))
                          : Icon(icon, size: 40, color: ink),
                    ),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          FbWholeWords(
                            child: Text(title, style: t.title.tinted(ink)),
                          ),
                          FbWholeWords(child: Text(line ?? '', style: second)),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A page below the rolled-up umbrella.
class RolledPage extends StatelessWidget {
  const RolledPage({
    required this.bar,
    required this.children,
    this.bottom,
    super.key,
  });

  final Widget bar;
  final List<Widget> children;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    final inset = MediaQuery.paddingOf(context).bottom;
    final below = EdgeInsets.fromLTRB(20, 12, 20, 12 + inset);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: fbSystemBars(context, darkBehind: true),
      child: Scaffold(
        backgroundColor: context.colors.ground,
        body: Stack(
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(height: FbRolledUmbrella.below(context)),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 56),
                    child: bar,
                  ),
                ),
                Expanded(
                  child: FbFadingEnd(
                    isOn: bottom != null,
                    child: SingleChildScrollView(
                      padding: EdgeInsets.only(
                        bottom: bottom == null ? inset : 0,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: children,
                      ),
                    ),
                  ),
                ),
                if (bottom case final bottom?)
                  Padding(padding: below, child: bottom),
              ],
            ),
            const Align(
              alignment: Alignment.topCenter,
              child: FbRolledUmbrella(),
            ),
            // The open one is gone, so that it can come down again.
            const Positioned.fill(child: FbUmbrella.away()),
          ],
        ),
      ),
    );
  }
}
