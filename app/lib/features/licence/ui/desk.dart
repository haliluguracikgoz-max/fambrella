import 'dart:async';

import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/licence/data/purchase.dart';
import 'package:fambrella/features/licence/data/shop.dart';
import 'package:fambrella/features/licence/ui/licence_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What the page knows about the store at this moment, and what one can do there.
@immutable
class Desk {
  const Desk({
    required this.product,
    required this.offer,
    required this.onBuy,
    required this.onRestore,
    required this.onRetry,
    required this.onPayOtherwise,
    required this.onAskAgain,
    required this.onLook,
    this.trouble,
    this.isBuying = false,
    this.isRestoring = false,
    this.isAskingAgain = false,
  });

  /// What this person is offered.
  final Product product;

  /// Without a price nothing can be bought.
  final AsyncValue<Offer> offer;
  final VoidCallback onBuy;
  final VoidCallback onRestore;

  /// Asks for the price again.
  final VoidCallback onRetry;

  /// Leaves a payment that is on its way to itself and leads back to the offer.
  final VoidCallback onPayOtherwise;

  /// Asks the store and our server about the payment, because the person wants to know.
  final VoidCallback onAskAgain;

  /// Asks our server alone, while the page waits.
  final VoidCallback onLook;

  /// Why the last try has not worked. Stays until the next one.
  final String? trouble;
  final bool isBuying;
  final bool isRestoring;
  final bool isAskingAgain;

  bool get isBusy => isBuying || isRestoring;

  /// Only somebody of 13 to 17 is offered the single year.
  bool get isForChild => product == Product.year;

  Offer? get _offer => offer.hasError ? null : offer.valueOrNull;

  /// Null when there is none to show.
  String? get price => _offer?.price;
  bool get isAsking => offer.isLoading;

  /// A phone that can never buy anything. Another one can do it for this one.
  bool get hasStore => switch (offer.error) {
    ShopError(problem: ShopProblem.noStore) => isAsking,
    _ => true,
  };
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

/// Stands in the place of what is sold on a phone without the store.
class NoStore extends StatelessWidget {
  const NoStore(this.desk, {this.style, super.key});

  final Desk desk;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) => Text(
    desk.product.noStore(context.l10n),
    style: style ?? context.type.body.tinted(context.colors.inkSoft),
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
              Text(desk.product.name(l10n), style: t.heading),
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
        if (desk.trouble case final trouble?)
          Padding(
            padding: const EdgeInsets.only(top: FbSpace.item),
            child: FbProblem(trouble),
          ),
        const SizedBox(height: FbSpace.x4),
        if (desk.price == null && !desk.isAsking)
          FbButton(l10n.coreRetry, onPressed: desk.onRetry)
        else
          FbButton(
            desk.product.buy(l10n),
            busy: desk.isBuying,
            onPressed: desk.price == null || desk.isBusy ? null : desk.onBuy,
          ),
        ?print,
      ],
    );
  }
}

/// What one can do while the payment is on its way. It arrives by itself, so this is
/// quiet; without it somebody who changes their mind would wait for days.
class WaitingCounter extends StatelessWidget {
  const WaitingCounter(this.desk, this.purchase, {super.key});

  final Desk desk;
  final Purchase purchase;

  @override
  Widget build(BuildContext context) => purchase.step == PurchaseStep.waits
      ? FbButton.quiet(
          desk.isForChild
              ? context.l10n.licenceApproveAgain
              : context.l10n.licencePendingOther,
          expand: true,
          onPressed: desk.onPayOtherwise,
        )
      : _PaidCounter(desk);
}

/// The store has the money and our server does not know yet. The page looks by itself,
/// so there is nothing to press for the first minute.
class _PaidCounter extends StatefulWidget {
  const _PaidCounter(this.desk);

  final Desk desk;

  @override
  State<_PaidCounter> createState() => _PaidCounterState();
}

class _PaidCounterState extends State<_PaidCounter> {
  static const _pause = Duration(seconds: 5);
  static const _looks = 12;

  late final Timer _timer;
  bool _isLooking = true;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(_pause, (timer) {
      if (timer.tick < _looks) return widget.desk.onLook();
      timer.cancel();
      setState(() => _isLooking = false);
    });
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FbButton.quiet(
    context.l10n.licenceRefresh,
    expand: true,
    busy: _isLooking || widget.desk.isAskingAgain,
    onPressed: widget.desk.onAskAgain,
  );
}

/// How far the payment has come, where the title of the page speaks of something else.
class WaitingWords extends StatelessWidget {
  const WaitingWords(
    this.desk,
    this.purchase, {
    required this.isOpen,
    super.key,
  });

  final Desk desk;
  final Purchase purchase;

  /// Whether Fambrella is on until then.
  final bool isOpen;

  @override
  Widget build(BuildContext context) {
    final t = context.type;
    final words = purchase.words(
      context.l10n,
      isOpen: isOpen,
      isChild: desk.isForChild,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: FbSpace.item,
      children: [
        Text(words.title, style: t.heading),
        Text(
          words.line,
          style: t.heading.copyWith(fontWeight: FontWeight.w500),
        ),
        WaitingCounter(desk, purchase),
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

/// What people would only find out afterwards, and the links of every store page.
class SmallPrint extends ConsumerWidget {
  const SmallPrint(this.desk, {this.hasDaysLeft = false, super.key})
    : _isInPage = false;

  SmallPrint._inPage(SmallPrint other)
    : desk = other.desk,
      hasDaysLeft = other.hasDaysLeft,
      _isInPage = true;

  final Desk desk;

  /// Free ones, or the last ones of a single year.
  final bool hasDaysLeft;

  /// Reads like the rest of the page there, from the start of the line.
  final bool _isInPage;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: _isInPage
              ? FbSpace.page.copyWith(top: FbSpace.x2)
              : const EdgeInsets.only(top: FbSpace.item),
          child: Align(
            alignment: _isInPage
                ? AlignmentDirectional.topStart
                : Alignment.topCenter,
            heightFactor: 1,
            child: FbWholeWords(
              balanced: !_isInPage,
              child: Text(
                desk.product.smallPrint(l10n, hasDaysLeft: hasDaysLeft),
                textAlign: _isInPage ? TextAlign.start : TextAlign.center,
                style: context.type.caption.tinted(context.colors.inkSoft),
              ),
            ),
          ),
        ),
        LegalLinks(
          isInPage: _isInPage,
          // A single year belongs to the account, there is nothing to restore.
          first: desk.product == Product.subscription
              ? _Link(
                  l10n.licenceRestore,
                  onTap: desk.isBusy ? null : desk.onRestore,
                  isBusy: desk.isRestoring,
                )
              : null,
        ),
      ],
    );
  }
}

/// The terms and the privacy policy, wherever something is sold.
class LegalLinks extends ConsumerWidget {
  const LegalLinks({
    this.isInPage = true,
    this.isLarge = false,
    this.first,
    super.key,
  });

  /// Their words begin where the sentences of the page do. Otherwise they stand in the
  /// middle, below the button.
  final bool isInPage;

  /// As large as what somebody with the big buttons reads.
  final bool isLarge;
  final Widget? first;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final open = ref.read(openLegalPageProvider);
    return Padding(
      padding: EdgeInsets.symmetric(
        horizontal: isInPage ? FbSpace.margin - _Link.inset : 0,
      ),
      child: Wrap(
        alignment: isInPage ? WrapAlignment.start : WrapAlignment.center,
        children: [
          ?first,
          _Link(
            l10n.licenceTerms,
            onTap: () => unawaited(open(LegalPage.terms)),
            isLink: true,
            isLarge: isLarge,
          ),
          _Link(
            l10n.licencePrivacy,
            onTap: () => unawaited(open(LegalPage.privacy)),
            isLink: true,
            isLarge: isLarge,
          ),
        ],
      ),
    );
  }
}

class _Link extends StatelessWidget {
  const _Link(
    this.label, {
    required this.onTap,
    this.isBusy = false,
    this.isLink = false,
    this.isLarge = false,
  });

  final String label;
  final VoidCallback? onTap;
  final bool isBusy;

  /// Leads out of the app.
  final bool isLink;
  final bool isLarge;

  static const inset = 14.0;

  @override
  Widget build(BuildContext context) => Semantics(
    button: !isLink,
    link: isLink,
    child: FbTap(
      onTap: onTap,
      borderRadius: FbRadius.fieldAll,
      child: ConstrainedBox(
        constraints: const BoxConstraints(
          minHeight: FbSize.touch,
          minWidth: FbSize.touch,
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: inset),
          child: Center(
            widthFactor: 1,
            child: isBusy
                ? const FbSpinner()
                : Text(
                    label,
                    style: (isLarge ? context.type.body : context.type.caption)
                        .tinted(context.colors.inkSoft)
                        .copyWith(fontWeight: FontWeight.w600),
                  ),
          ),
        ),
      ),
    ),
  );
}
