import 'dart:async';

import 'package:fambrella/features/licence/data/purchase.dart';
import 'package:fambrella/features/licence/ui/desk.dart';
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
  const TrialPage(this.licence, this.desk, {required this.step, super.key});

  final Licence licence;
  final Desk desk;

  /// Of a payment that is on its way.
  final PurchaseStep? step;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final (title, line) = switch (step) {
      PurchaseStep.waits => (
        l10n.licencePendingTitle,
        l10n.licencePendingTrial,
      ),
      PurchaseStep.paid => (l10n.licencePaidTitle, l10n.licencePaidTrial),
      _ => (
        licence.stateIn(l10n, context.format) ?? l10n.licenceTitle,
        l10n.licenceTrialLine,
      ),
    };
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
        FbStepTitle(title, subtitle: line),
        ?more,
      ],
    );
    if (step case final step?) return page(bottom: WaitingCounter(desk, step));
    if (!desk.hasStore) return page(bottom: const NoStore());
    return PrintPlace(
      print: SmallPrint(desk, startsToday: true),
      builder: (context, {inPage, below}) => page(
        more: inPage,
        bottom: DeskCounter(desk, print: below),
      ),
    );
  }
}

/// Right after subscribing. When Fambrella was off, the umbrella opens again.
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
            wasClosed ? l10n.licenceOpened : l10n.licenceActiveTitle,
            subtitle: licence.stateIn(l10n, context.format),
          ),
        ),
      ],
    );
  }
}

/// Paid: when it renews, for whom it counts, and the way to end it.
class ActivePage extends ConsumerWidget {
  const ActivePage(this.licence, {super.key});

  final Licence licence;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final format = context.format;
    final next = licence.stateIn(l10n, format);
    // Another store has its own prices.
    final price = licence.renews && licence.store == LicenceStore.play
        ? ref.watch(offerProvider).valueOrNull?.price
        : null;
    return FbPage(
      title: l10n.licenceActiveTitle,
      subtitle: next == null
          ? null
          : [next, if (price != null) format.isolate(price)].join(' · '),
      body: FbGroup(
        children: [
          FbRow(
            icon: FbIcons.envelopeSimple,
            title: format.address(ref.watch(userProvider)?.email ?? ''),
            subtitle: l10n.licenceAllDevices,
          ),
          if (licence.store case final store?)
            FbRow(
              icon: FbIcons.creditCard,
              title: l10n.licenceManage,
              subtitle: store == LicenceStore.play ? l10n.licenceAtStore : null,
              onTap: () => unawaited(manageSubscription(context, ref)),
            ),
        ],
      ),
    );
  }
}
