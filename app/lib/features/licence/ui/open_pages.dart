import 'dart:async';

import 'package:fambrella/features/licence/data/purchase.dart';
import 'package:fambrella/features/licence/data/shop.dart';
import 'package:fambrella/features/licence/ui/desk.dart';
import 'package:fambrella/features/licence/ui/licence_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The open umbrella with my face in the lit panel: everything is on.
FbUmbrella _mine(BuildContext context, WidgetRef ref, {bool opens = false}) {
  final user = ref.watch(userProvider);
  final name = user?.displayName ?? '';
  final scale = context.textScale;
  final isHuge = scale >= 1.6;
  return FbUmbrella(
    places: [
      null,
      FbUmbrellaPlace(
        id: user?.id ?? '',
        // In very large letters it would push the face out of the cloth.
        name: isHuge ? '' : name,
        face: (size) => FbAvatar(
          name: name.isEmpty ? user?.email ?? '' : name,
          colorIndex: ref.watch(meProvider)?.colorIndex ?? 0,
          photoUrl: user?.photoUrl,
          size: size,
        ),
      ),
      null,
    ],
    lit: 1,
    edge: isHuge
        ? 148
        : scale > 1.15
        ? 220
        : 260,
    face: isHuge ? 48 : 72,
    opens: opens,
  );
}

/// During the free days. It opens only when somebody asks for it.
class TrialPage extends ConsumerWidget {
  const TrialPage(this.licence, this.desk, {required this.purchase, super.key});

  final Licence licence;
  final Desk desk;

  /// A payment that is on its way.
  final Purchase? purchase;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final words =
        purchase?.words(l10n, isOpen: true, isChild: desk.isForChild) ??
        (
          title: licence.stateIn(l10n, context.format) ?? l10n.licenceTitle,
          line:
              '${desk.product.afterTrial(l10n)} '
              '${licence.withoutPaying(l10n)}',
        );
    Widget page({Widget? more, Widget? bottom}) => FbUmbrellaPage.high(
      umbrella: _mine(context, ref),
      onCanopy: FbCanopyBar(
        end: FbIconButton(
          FbIcons.x,
          label: l10n.coreClose,
          color: context.colors.onCanopy,
          onPressed: () => fbGoBack(context),
        ),
      ),
      bottom: bottom,
      children: [
        const SizedBox(height: FbSpace.x4),
        FbStepTitle(words.title, subtitle: words.line),
        ?more,
      ],
    );
    if (purchase case final purchase?) {
      return page(bottom: WaitingCounter(desk, purchase));
    }
    if (!desk.hasStore) return page(bottom: NoStore(desk));
    return PrintPlace(
      print: SmallPrint(desk, hasDaysLeft: true),
      builder: (context, {inPage, below}) => page(
        more: inPage,
        bottom: DeskCounter(desk, print: below),
      ),
    );
  }
}

/// Right after paying. When Fambrella was off, the umbrella opens again.
class OpenedPage extends ConsumerWidget {
  const OpenedPage(this.licence, {required this.wasClosed, super.key});

  final Licence licence;
  final bool wasClosed;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return FbUmbrellaPage.high(
      umbrella: _mine(context, ref, opens: wasClosed),
      bottom: FbButton(
        wasClosed ? l10n.coreContinue : l10n.coreDone,
        tall: ref.watch(simpleModeProvider),
        onPressed: () => wasClosed ? context.go(Links.home) : fbGoBack(context),
      ),
      children: [
        const SizedBox(height: FbSpace.x4),
        Semantics(
          liveRegion: true,
          child: FbStepTitle(
            wasClosed ? l10n.licenceOpened : _paidTitle(l10n, licence),
            subtitle: licence.stateIn(l10n, context.format),
          ),
        ),
      ],
    );
  }
}

String _paidTitle(L10n l10n, Licence licence) =>
    licence.kind == LicenceKind.year
    ? l10n.licenceOnceActive
    : l10n.licenceActiveTitle;

/// Paid: until when, for whom it counts, and the way to end what renews itself. A single
/// year does not, so its last days offer the next one.
class ActivePage extends ConsumerWidget {
  const ActivePage(this.licence, {this.desk, this.purchase, super.key});

  final Licence licence;

  /// Only while the next year is offered.
  final Desk? desk;

  /// A payment for it that is on its way.
  final Purchase? purchase;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final desk = this.desk;
    if (desk == null) return _page(context, ref);
    if (purchase case final purchase?) {
      return _page(
        context,
        ref,
        bottom: WaitingWords(desk, purchase, isOpen: true),
      );
    }
    if (!desk.hasStore) return _page(context, ref, bottom: NoStore(desk));
    return PrintPlace(
      print: SmallPrint(desk, hasDaysLeft: true),
      builder: (context, {inPage, below}) => _page(
        context,
        ref,
        more: inPage,
        bottom: DeskCounter(desk, print: below),
      ),
    );
  }

  Widget _page(
    BuildContext context,
    WidgetRef ref, {
    Widget? more,
    Widget? bottom,
  }) {
    final l10n = context.l10n;
    final format = context.format;
    final next = licence.stateIn(l10n, format);
    // Another store has its own prices.
    final price = licence.renews && licence.store == LicenceStore.play
        ? ref.watch(offerProvider(Product.subscription)).valueOrNull?.price
        : null;
    return FbPage(
      title: _paidTitle(l10n, licence),
      subtitle: next == null
          ? null
          : purchase == null && desk != null
          ? '$next. ${licence.withoutPaying(l10n)}'
          : [next, if (price != null) format.isolate(price)].join(' · '),
      bottom: bottom,
      // The offer says itself for whom it is.
      body: desk != null
          ? more ?? const SizedBox.shrink()
          : FbGroup(
              children: [
                FbRow(
                  icon: FbIcons.envelopeSimple,
                  title: format.address(ref.watch(userProvider)?.email ?? ''),
                  subtitle: l10n.licenceAllDevices,
                ),
                if (licence.store case final store?
                    when licence.kind != LicenceKind.year)
                  FbRow(
                    icon: FbIcons.creditCard,
                    title: l10n.licenceManage,
                    subtitle: store == LicenceStore.play
                        ? l10n.licenceAtStore
                        : null,
                    onTap: () => unawaited(manageSubscription(context, ref)),
                  ),
              ],
            ),
    );
  }
}
