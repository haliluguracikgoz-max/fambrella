import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Who sees me, and whom do I see? The title is the answer, and its switch is the one
/// for everybody.
class SharingScreen extends ConsumerWidget {
  const SharingScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final read = ref.watch(sharesProvider);
    final shares = read.hasError ? null : read.valueOrNull?.value;
    // Without others there is nobody to answer about.
    final answer = shares == null || shares.items.isEmpty ? null : shares;
    final problem = ref.watch(sendingProblemProvider);
    return FbLiveBuilder(
      builder: (context) => FbPage(
        title: answer == null
            ? l10n.sharingTitle
            : context.format.seenBy(answer.seenBy, problem: problem),
        subtitle: answer == null
            ? null
            : problem != null && problem.isSilent && answer.seenBy > 0
            ? l10n.sharingSeeingOnly(n: answer.seenBy)
            : l10n.sharingSeeing(n: answer.seenBy),
        titleEnd: answer == null
            ? null
            : FbSwitch.alone(
                label: l10n.sharingSwitchAll,
                value: answer.items.any((share) => share.isOn),
                onChanged: (on) => unawaited(_setAll(context, ref, on: on)),
              ),
        onRefresh: ref.read(sharesProvider.notifier).refresh,
        body: FbData(
          value: read,
          onRetry: () => ref.invalidate(sharesProvider),
          isEmpty: (shares) => shares.items.isEmpty,
          empty: const _Alone(),
          builder: (context, shares) => _People(shares),
        ),
      ),
    );
  }

  /// On works at once and brings back what was there before. Off hides the others too,
  /// so it gets a page.
  Future<void> _setAll(
    BuildContext context,
    WidgetRef ref, {
    required bool on,
  }) async {
    try {
      if (on && await ref.read(shareSwitchProvider).bringEverybodyBack()) {
        return;
      }
    } on ApiError catch (e) {
      if (context.mounted) showFbToast(context, e.text(context.l10n));
      return;
    }
    if (!context.mounted) return;
    await context.push<void>(
      Links.sharingWith(null, mode: on ? ShareMode.precise : ShareMode.off),
    );
  }
}

class _People extends ConsumerWidget {
  const _People(this.shares);

  final Shares shares;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final members = ref.watch(familyNowProvider)?.others ?? const <Member>[];
    final (seeing, blind) = (<Widget>[], <Widget>[]);
    for (final member in members) {
      final share = shares[member.id];
      if (share == null) continue;
      (share.isMutual ? seeing : blind).add(_PersonRow(member, share));
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const _NotSent(),
        if (seeing.isNotEmpty) FbGroup.people(children: seeing),
        if (seeing.isNotEmpty && blind.isNotEmpty)
          const SizedBox(height: FbSpace.x6),
        if (blind.isNotEmpty) FbGroup.people(children: blind),
        Padding(
          padding: const EdgeInsets.all(FbSpace.margin),
          child: Text(
            context.l10n.sharingSos,
            style: context.type.caption.tinted(context.colors.inkSoft),
          ),
        ),
      ],
    );
  }
}

/// The row leads to how this person sees me, the switch is for on and off.
class _PersonRow extends ConsumerWidget {
  const _PersonRow(this.member, this.share);

  final Member member;
  final MemberShare share;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final isOffByThem = share.isOn && !share.isMutual;
    void open({ShareMode? mode}) =>
        unawaited(context.push<void>(Links.sharingWith(member.id, mode: mode)));
    return FbRow(
      leading: FbAvatar(
        name: member.name,
        colorIndex: member.colorIndex,
        photoUrl: member.photoUrl,
        state: isOffByThem ? FbPersonState.locationHidden : FbPersonState.ok,
      ),
      title: member.name,
      subtitle: isOffByThem
          ? l10n.sharingOffByThem
          : context.format.share(share.mine),
      onTap: open,
      trailing: FbSwitch.alone(
        label: l10n.sharingSwitchOne(name: context.format.isolate(member.name)),
        value: share.isOn,
        onChanged: (on) => on
            ? unawaited(shareAgain(context, ref, share))
            : open(mode: ShareMode.off),
      ),
    );
  }
}

/// Why this phone sends no position although I share it. One tap leads to what is
/// missing.
class _NotSent extends ConsumerWidget {
  const _NotSent();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final problem = ref.watch(sendingProblemProvider);
    if (problem == null) return const SizedBox.shrink();
    final (action, path) = switch (problem) {
      SendingProblem.permission || SendingProblem.background => (
        l10n.sharingAllow,
        Links.locationDisclosure,
      ),
      SendingProblem.phone => (l10n.sharingSwitchOn, Links.locationDisclosure),
      SendingProblem.protection => (l10n.sharingSwitchOn, Links.protection),
    };
    return Padding(
      padding: FbSpace.page.copyWith(bottom: FbSpace.item),
      child: FbBanner(
        tone: FbTone.warn,
        icon: FbIcons.gpsSlash,
        title: l10n.sharingNotSent(why: problem.name),
        actionLabel: action,
        onAction: () => unawaited(context.push<void>(path)),
      ),
    );
  }
}

class _Alone extends ConsumerWidget {
  const _Alone();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final mayInvite = ref.watch(meProvider)?.role.managesFamily ?? false;
    return FbEmpty(
      picture: 'invite',
      title: l10n.sharingAlone,
      body: l10n.sharingAloneBody,
      action: mayInvite
          ? FbButton(
              l10n.coreInvite,
              expand: false,
              onPressed: () =>
                  unawaited(context.push<void>(Links.inviteSomebody)),
            )
          : null,
    );
  }
}
