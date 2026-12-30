import 'dart:async';
import 'dart:math' as math;

import 'package:collection/collection.dart';
import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/plan/data/offers.dart';
import 'package:fambrella/features/plan/data/payment.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Bir ay geriye bak": the one thing that costs money. It never opens by itself.
class PlanScreen extends ConsumerStatefulWidget {
  const PlanScreen({super.key});

  @override
  ConsumerState<PlanScreen> createState() => _PlanScreenState();
}

class _PlanScreenState extends ConsumerState<PlanScreen> {
  late final AppLifecycleListener _lifecycle;

  @override
  void initState() {
    super.initState();
    // Whoever comes back from Google Play may have cancelled there.
    _lifecycle = AppLifecycleListener(onShow: _check);
    _check();
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  void _check() => unawaited(ref.read(paymentProvider.notifier).check());

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    if (family == null) {
      return FbPage(
        body: FbData(
          value: ref.watch(familyProvider),
          onRetry: ref.read(familyProvider.notifier).refresh,
          builder: (_, _) => const SizedBox.shrink(),
        ),
      );
    }
    if (!mayBuyPlus(family)) return const FbPage(body: FbGone());
    if (family.plan == FamilyPlan.plus) return _Active(family);
    return switch (ref.watch(paymentProvider)) {
      PaidFor(:final familyId) when familyId == family.id => _PlanPage(
        title: l10n.planPaid,
        body: l10n.planPaidBody,
      ),
      PaidFor(:final purchase) => _Elsewhere(purchase, family.id),
      MoneyOnItsWay() => _PlanPage(
        title: l10n.planWaits,
        body: l10n.planWaitsBody,
      ),
      NothingPaid(:final refusal) => _Offers(
        family.id,
        refusal: refusal?.text(l10n),
        key: ValueKey(family.id),
      ),
    };
  }
}

/// The family has it. Whoever pays can change and cancel it.
class _Active extends ConsumerWidget {
  const _Active(this.family);

  final FamilyState family;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final plan = ref.watch(planProvider).valueOrNull?.value;
    final buyer = family.member(plan?.buyerId ?? '');
    final isMine = buyer != null && family.isMe(buyer);
    return _PlanPage(
      title: l10n.planOn,
      body: [
        l10n.planOnBody,
        if (plan case Plan(:final renews, buyerId: _?))
          renews ? l10n.planRenews : l10n.planEnds,
        if (buyer != null && !isMine)
          l10n.planManagedBy(name: context.format.isolate(buyer.name)),
      ].join('\n'),
      action: isMine
          ? FbButton.outline(
              l10n.planManage,
              onPressed: () => unawaited(manageSubscription(context, ref)),
            )
          : null,
    );
  }
}

/// The person pays already, but for another family.
class _Elsewhere extends ConsumerStatefulWidget {
  const _Elsewhere(this.purchase, this.familyId);

  final PlusPurchase purchase;
  final String familyId;

  @override
  ConsumerState<_Elsewhere> createState() => _ElsewhereState();
}

class _ElsewhereState extends ConsumerState<_Elsewhere> {
  bool _isBusy = false;
  String? _problem;

  Future<void> _move() async {
    setState(() {
      _isBusy = true;
      _problem = null;
    });
    try {
      await ref
          .read(paymentProvider.notifier)
          .move(widget.purchase, widget.familyId);
    } on ApiError catch (e) {
      if (mounted) _problem = e.text(context.l10n);
    }
    if (mounted) setState(() => _isBusy = false);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return _PlanPage(
      title: l10n.planElsewhere,
      body: l10n.planElsewhereBody,
      problem: _problem,
      action: FbButton(l10n.planMove, busy: _isBusy, onPressed: _move),
    );
  }
}

/// The family does not have it. Prices are only what the shop says; without its answer
/// there is neither a price nor a way to buy.
class _Offers extends ConsumerStatefulWidget {
  const _Offers(this.familyId, {required this.refusal, super.key});

  final String familyId;

  /// Why our server does not accept what somebody has paid.
  final String? refusal;

  @override
  ConsumerState<_Offers> createState() => _OffersState();
}

class _OffersState extends ConsumerState<_Offers> {
  PlusPeriod _period = PlusPeriod.yearly;
  bool _isBuying = false;
  String? _problem;

  Future<void> _buy(PlusOffer offer) async {
    setState(() {
      _isBuying = true;
      _problem = null;
    });
    try {
      await ref
          .read(paymentProvider.notifier)
          .buy(offer, familyId: widget.familyId);
    } on ShopError {
      if (mounted) _problem = context.l10n.planShopSilent;
    }
    if (mounted) setState(() => _isBuying = false);
  }

  @override
  Widget build(BuildContext context) => ref
      .watch(offersProvider)
      .when(
        skipLoadingOnRefresh: false,
        data: _page,
        loading: () => _page(null),
        error: (_, _) {
          final l10n = context.l10n;
          return _PlanPage(
            title: l10n.planLookBack,
            body: l10n.planLookBackBody,
            problem: l10n.planShopSilent,
            action: FbButton.outline(
              l10n.coreRetry,
              onPressed: () => ref.invalidate(offersProvider),
            ),
            note: l10n.planFree,
          );
        },
      );

  /// [offers] are null as long as the shop has not answered.
  Widget _page(List<PlusOffer>? offers) {
    final l10n = context.l10n;
    final sorted = [...?offers].sortedBy<num>((offer) => offer.period.index);
    final chosen =
        sorted.firstWhereOrNull((offer) => offer.period == _period) ??
        sorted.firstOrNull;
    final isEmpty = offers != null && chosen == null;
    return _PlanPage(
      title: l10n.planLookBack,
      body: l10n.planLookBackBody,
      rows: [
        if (offers == null)
          const FbSkeletonRows(count: 2, avatar: false)
        else
          for (final offer in sorted)
            _OfferRow(
              offer,
              isChosen: offer == chosen,
              onTap: _isBuying
                  ? null
                  : () => setState(() => _period = offer.period),
            ),
      ],
      problem: _isBuying ? null : _problem ?? widget.refusal,
      isWaiting: offers == null,
      action: FbButton(
        isEmpty ? l10n.planSoon : l10n.planGet,
        busy: _isBuying,
        onPressed: chosen == null ? null : () => _buy(chosen),
      ),
      note: isEmpty ? l10n.planFree : l10n.planTerms,
      hasLegal: !isEmpty,
    );
  }
}

/// One way to pay: a ring, how long it lasts, what it costs.
class _OfferRow extends StatelessWidget {
  const _OfferRow(this.offer, {required this.isChosen, required this.onTap});

  final PlusOffer offer;
  final bool isChosen;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final t = context.type;
    final format = context.format;
    final month = switch (offer.period) {
      PlusPeriod.yearly => perMonth(offer),
      PlusPeriod.monthly => null,
    };
    final height = t.body.fontSize! * t.body.height!;
    final line = MediaQuery.textScalerOf(context).scale(height);
    return MergeSemantics(
      child: Semantics(
        inMutuallyExclusiveGroup: true,
        checked: isChosen,
        child: FbTap(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: FbSpace.x4,
              children: [
                // In the middle of the first line, however large the words are.
                SizedBox(
                  height: math.max(line, FbSize.icon),
                  child: Center(child: FbRadioMark(value: isChosen)),
                ),
                Expanded(
                  child: Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    spacing: FbSpace.item,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(switch (offer.period) {
                            PlusPeriod.yearly => l10n.planYearly,
                            PlusPeriod.monthly => l10n.planMonthly,
                          }, style: t.body),
                          if (month != null)
                            Text(
                              l10n.planPerMonth(price: format.isolate(month)),
                              style: t.caption.tabular.tinted(
                                context.colors.inkSoft,
                              ),
                            ),
                        ],
                      ),
                      // As high as the line of the words, so that both stand on it.
                      Text(
                        format.isolate(offer.price),
                        style: t.label.tabular.copyWith(
                          height: height / t.label.fontSize!,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The picture, one thing to say, and at most one thing to do. Closed with an X, because
/// nobody has to go through here.
class _PlanPage extends StatelessWidget {
  const _PlanPage({
    required this.title,
    required this.body,
    this.rows = const [],
    this.problem,
    this.isWaiting = false,
    this.action,
    this.note,
    this.hasLegal = false,
  });

  final String title;
  final String body;
  final List<Widget> rows;
  final String? problem;

  /// What is below keeps its place but stays away, so that nothing jumps later.
  final bool isWaiting;
  final Widget? action;
  final String? note;

  /// Whether something can be bought. Google Play then wants both texts within reach.
  final bool hasLegal;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final below = action == null && note == null
        ? null
        : Visibility(
            visible: !isWaiting,
            maintainState: true,
            maintainAnimation: true,
            maintainSize: true,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ?action,
                if (note case final note?)
                  Padding(
                    padding: const EdgeInsets.only(top: FbSpace.item),
                    child: Text(
                      note,
                      textAlign: TextAlign.center,
                      style: t.caption.tinted(c.inkSoft),
                    ),
                  ),
                if (hasLegal) const _Legal(),
              ],
            ),
          );
    // Fixed below, the button and all it needs would cover the prices in large text.
    final flows = rows.isNotEmpty;
    return FbPage(
      hasBack: false,
      actions: [
        FbIconButton(
          FbIcons.x,
          label: context.l10n.coreClose,
          onPressed: () => fbGoBack(context),
        ),
      ],
      body: FbPictureAbove(
        'history',
        size: 184,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: FbSpace.page.copyWith(bottom: FbSpace.x4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: FbSpace.x1,
                children: [
                  FbTitle(title),
                  Text(body, style: t.body.tinted(c.inkSoft)),
                ],
              ),
            ),
            ...rows,
            if (problem case final problem?)
              FbReveal(
                news: problem,
                child: Padding(
                  padding: FbSpace.page,
                  child: Semantics(
                    liveRegion: true,
                    child: Text(problem, style: t.caption.tinted(c.sosText)),
                  ),
                ),
              ),
            if (flows)
              Padding(
                padding: FbSpace.page.copyWith(top: FbSpace.item),
                child: below,
              ),
          ],
        ),
      ),
      bottom: flows ? null : below,
    );
  }
}

/// The two texts that hold for everybody who buys.
class _Legal extends ConsumerWidget {
  const _Legal();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final open = ref.read(openLegalPageProvider);
    return Wrap(
      alignment: WrapAlignment.center,
      spacing: FbSpace.x6,
      children: [
        for (final (words, page) in [
          (l10n.planTermsOfUse, LegalPage.terms),
          (l10n.planPolicy, LegalPage.privacy),
        ])
          Semantics(
            link: true,
            child: FbTap(
              onTap: () => unawaited(open(page)),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: FbSize.touch),
                child: Center(
                  widthFactor: 1,
                  child: Text(
                    words,
                    style: context.type.caption
                        .tinted(context.colors.rain)
                        .copyWith(fontWeight: FontWeight.w600),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
