import 'dart:async';

import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/licence/data/shop.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Whether the person is 13 to 17. Then a parent approves what they buy.
final isMinorProvider = Provider<bool>((ref) {
  final session = ref.watch(sessionProvider);
  final memberships = session is SignedIn ? session.memberships : null;
  return memberships?.any((family) => family.role == Role.child) ?? false;
});

/// What the page knows about the store at this moment, and what one can do there.
@immutable
class Desk {
  const Desk({
    required this.offer,
    required this.onBuy,
    required this.onRestore,
    required this.onRetry,
    this.isBuying = false,
    this.isRestoring = false,
    this.news,
  });

  /// Without a price nothing can be bought.
  final AsyncValue<Offer> offer;
  final VoidCallback onBuy;
  final VoidCallback onRestore;

  /// Asks for the price again.
  final VoidCallback onRetry;
  final bool isBuying;
  final bool isRestoring;

  /// What the person should know after trying to buy or to restore.
  final String? news;

  bool get isBusy => isBuying || isRestoring;

  Offer? get _offer => offer.hasError ? null : offer.valueOrNull;

  /// Null when there is none to show.
  String? get price => _offer?.price;
  bool get isAsking => offer.isLoading;

  String? newsIn(L10n l10n) =>
      news ??
      (isAsking
          ? null
          : switch (offer.error) {
              ShopError(problem: ShopProblem.offline) => l10n.coreOfflineTitle,
              ShopError(problem: ShopProblem.noStore) => l10n.licenceNoStore,
              _ => null,
            });
}

/// Where the small print stands: below the button as long as the page need not scroll
/// for it, otherwise at the end of what scrolls. What is sold, the price and the button
/// always stay at the lower edge.
class PrintPlace extends StatefulWidget {
  const PrintPlace({required this.print, required this.builder, super.key});

  final SmallPrint print;

  /// Gets the small print in the one place or in the other.
  final Widget Function(BuildContext context, {Widget? inPage, Widget? below})
  builder;

  @override
  State<PrintPlace> createState() => _PrintPlaceState();
}

class _PrintPlaceState extends State<PrintPlace> {
  /// Null until the page was laid out for the first time.
  bool? _fits;

  bool _measure(ScrollMetricsNotification notification) {
    final fits = notification.metrics.maxScrollExtent < 1;
    if (notification.depth == 0 && fits != _fits) setState(() => _fits = fits);
    return false;
  }

  @override
  Widget build(BuildContext context) =>
      NotificationListener<ScrollMetricsNotification>(
        onNotification: _measure,
        child: (_fits ?? false)
            ? widget.builder(context, below: widget.print)
            : widget.builder(
                context,
                inPage: Visibility.maintain(
                  visible: _fits != null,
                  child: Padding(
                    padding: const EdgeInsets.only(top: FbSpace.x6),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Padding(padding: FbSpace.page, child: ForWhom()),
                        SmallPrint._inPage(widget.print),
                      ],
                    ),
                  ),
                ),
              ),
      );
}

/// What is sold, what it costs and the one button. The same in every form of the page.
class DeskCounter extends StatelessWidget {
  const DeskCounter(this.desk, {this.print, super.key});

  final Desk desk;

  /// Null when it stands elsewhere.
  final Widget? print;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final t = context.type;
    final soft = t.caption.tinted(context.colors.inkSoft);
    final news = desk.newsIn(l10n);
    final print = this.print;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        MergeSemantics(
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: FbSpace.x4,
            children: [
              Text(l10n.licenceYearly, style: t.heading),
              if (desk.price case final price?)
                Text(context.format.isolate(price), style: t.heading.tabular)
              else if (desk.isAsking)
                const FbSkeletonPulse(child: FbSkeleton(width: 56, height: 16))
              else
                Text(l10n.licenceNoPrice, style: soft),
            ],
          ),
        ),
        if (print != null) const ForWhom(),
        if (news != null)
          Padding(
            padding: const EdgeInsets.only(top: FbSpace.x2),
            child: Semantics(
              liveRegion: true,
              child: Text(news, style: t.caption),
            ),
          ),
        const SizedBox(height: FbSpace.x4),
        if (desk.price == null && !desk.isAsking)
          FbButton(l10n.coreRetry, onPressed: desk.onRetry)
        else
          FbButton(
            l10n.licenceSubscribe,
            busy: desk.isBuying,
            onPressed: desk.price == null || desk.isBusy ? null : desk.onBuy,
          ),
        ?print,
      ],
    );
  }
}

/// "ayse@example.com için, bütün cihazlarında"
class ForWhom extends ConsumerWidget {
  const ForWhom({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mail = ref.watch(userProvider)?.email;
    if (mail == null) return const SizedBox.shrink();
    return Text(
      context.l10n.licenceForMail(mail: context.format.isolate(mail)),
      style: context.type.caption.tinted(context.colors.inkSoft),
    );
  }
}

/// What people would only find out afterwards, and the three links of every store page.
class SmallPrint extends ConsumerWidget {
  const SmallPrint(
    this.desk, {
    this.startsToday = false,
    this.isMinor = false,
    super.key,
  }) : _isInPage = false;

  SmallPrint._inPage(SmallPrint other)
    : desk = other.desk,
      startsToday = other.startsToday,
      isMinor = other.isMinor,
      _isInPage = true;

  final Desk desk;

  /// During the free days: they are not added to the year.
  final bool startsToday;
  final bool isMinor;

  /// Reads like the rest of the page there, from the start of the line.
  final bool _isInPage;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final open = ref.read(openLegalPageProvider);
    final words = [
      if (startsToday) l10n.licenceStartsToday,
      l10n.licenceRenews,
      if (isMinor) l10n.licenceMinor else l10n.licenceEachOwn,
    ].join(' ');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: _isInPage
              ? FbSpace.page.copyWith(top: FbSpace.x2)
              : const EdgeInsets.only(top: FbSpace.item),
          child: FbWholeWords(
            balanced: !_isInPage,
            child: Text(
              words,
              textAlign: _isInPage ? TextAlign.start : TextAlign.center,
              style: context.type.caption.tinted(context.colors.inkSoft),
            ),
          ),
        ),
        Padding(
          // There their words begin where the sentence does.
          padding: EdgeInsets.symmetric(
            horizontal: _isInPage ? FbSpace.margin - _Link.inset : 0,
          ),
          child: Wrap(
            alignment: _isInPage ? WrapAlignment.start : WrapAlignment.center,
            children: [
              _Link(
                l10n.licenceRestore,
                onTap: desk.isBusy ? null : desk.onRestore,
                isBusy: desk.isRestoring,
              ),
              _Link(
                l10n.licenceTerms,
                onTap: () => unawaited(open(LegalPage.terms)),
                isLink: true,
              ),
              _Link(
                l10n.licencePrivacy,
                onTap: () => unawaited(open(LegalPage.privacy)),
                isLink: true,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Link extends StatelessWidget {
  const _Link(
    this.label, {
    required this.onTap,
    this.isBusy = false,
    this.isLink = false,
  });

  final String label;
  final VoidCallback? onTap;
  final bool isBusy;

  /// Leads out of the app.
  final bool isLink;

  static const inset = 14.0;

  @override
  Widget build(BuildContext context) => Semantics(
    button: !isLink,
    link: isLink,
    child: FbTap(
      onTap: onTap,
      borderRadius: FbRadius.fieldAll,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: inset),
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            minHeight: FbSize.touch,
            minWidth: FbSize.touch,
          ),
          child: Center(
            widthFactor: 1,
            child: isBusy
                ? const FbSpinner()
                : Text(
                    label,
                    style: context.type.caption
                        .tinted(context.colors.inkSoft)
                        .copyWith(fontWeight: FontWeight.w600),
                  ),
          ),
        ),
      ),
    ),
  );
}
