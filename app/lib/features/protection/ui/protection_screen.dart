import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/protection/data/own_protection.dart';
import 'package:fambrella/features/protection/data/settings.dart';
import 'package:fambrella/features/protection/ui/days_sheet.dart';
import 'package:fambrella/features/protection/ui/family_arc.dart';
import 'package:fambrella/features/protection/ui/rows.dart';
import 'package:fambrella/features/protection/ui/setting_words.dart';
import 'package:fambrella/features/protection/ui/stop_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Whether my family can reach me on this phone, and what to do when it cannot.
class ProtectionScreen extends ConsumerStatefulWidget {
  const ProtectionScreen({super.key});

  @override
  ConsumerState<ProtectionScreen> createState() => _ProtectionScreenState();
}

class _ProtectionScreenState extends ConsumerState<ProtectionScreen> {
  /// Put right while this page was open: they get their tick and then make room.
  final _solved = <Fault>[];

  /// The person was sent to the right screen and came back without a change.
  PhoneSetting? _unchanged;

  /// The next step leads to a screen of the phone's maker, which nobody knows.
  PhoneSetting? _ofMaker;

  @override
  void initState() {
    super.initState();
    ref.listenManual<PhoneSettings?>(
      ownSettingsProvider,
      _onChange,
      fireImmediately: true,
    );
  }

  void _onChange(PhoneSettings? before, PhoneSettings? now) {
    if (now == null) return;
    if (before != null) {
      final gone = before.missing.toSet().difference(now.missing.toSet());
      final faults = faultsIn(before, context.l10n);
      if (gone.isNotEmpty) {
        setState(() {
          _solved.addAll(faults.where((one) => gone.contains(one.setting)));
          if (gone.contains(_unchanged)) _unchanged = null;
        });
      }
    }
    unawaited(_lookAhead(now.missing.firstOrNull));
  }

  Future<void> _lookAhead(PhoneSetting? first) async {
    var isOfMaker = false;
    if (first != null) {
      await quietly(() async {
        final step = await ref
            .read(fbCoreProvider)
            .nextStep(first.guards.first);
        isOfMaker = step == GuardStep.maker;
      });
    }
    if (mounted) setState(() => _ofMaker = isOfMaker ? first : null);
  }

  Future<void> _fix(PhoneSetting setting) async {
    switch (setting) {
      // Google wants our own words about these two right before Android asks.
      case PhoneSetting.location:
        await context.push<bool>(Links.locationDisclosure);
      case PhoneSetting.sms:
        await context.push<bool>(Links.smsDisclosure);
      case _:
        await quietly(() => ref.read(fbCoreProvider).fix(setting.guards.first));
    }
    if (!mounted) return;
    ref.invalidate(protectionProvider);
    final guards = await ref.read(protectionProvider.future);
    final isMissing = PhoneSettings(
      guards,
      needsSms: true,
    ).missing.contains(setting);
    if (mounted) setState(() => _unchanged = isMissing ? setting : null);
  }

  @override
  Widget build(BuildContext context) {
    final settings = ref.watch(ownSettingsProvider);
    final isStopped = ref.watch(protectionPausedProvider).valueOrNull;
    final family = ref.watch(familyNowProvider);
    // Nothing is claimed before the phone has said it.
    if (settings == null || isStopped == null || family == null) {
      return FbPage(
        title: context.l10n.protectionTitle,
        body: const SizedBox.shrink(),
      );
    }
    if (isStopped) return _Stopped(family);
    return FbLiveBuilder(
      every: const Duration(seconds: 5),
      builder: (context) => _page(context, family, settings),
    );
  }

  Widget _page(
    BuildContext context,
    FamilyState family,
    PhoneSettings settings,
  ) {
    final l10n = context.l10n;
    final link = _Link.of(ref.watch(linkStateProvider).valueOrNull);
    final days = ref.watch(linkDaysProvider).valueOrNull;
    final faults = faultsIn(
      settings,
      l10n,
      drops: days?.drops ?? 0,
      days: days?.days.length ?? 1,
    );
    final first = faults.firstOrNull;
    final showsFamily = faults.isEmpty && _solved.isEmpty;
    return FbPage(
      title: link.isGone
          ? l10n.protectionNoLink
          : first != null
          ? l10n.protectionMissing(n: faults.length)
          : l10n.protectionReady,
      subtitle: link.isGone
          ? l10n.protectionNoLinkMeans(
              why: link.hasNoNetwork ? 'network' : 'other',
            )
          : first != null
          ? l10n.protectionMissingMeans
          : l10n.protectionReadyMeans,
      bottom: first != null
          ? FbButton(
              first.isWorst
                  ? l10n.protectionFixMute
                  : l10n.protectionFix(what: first.setting.name),
              onPressed: () => unawaited(_fix(first.setting)),
            )
          : link.isGone
          ? null
          : FbButton.outline(
              l10n.protectionTrySiren,
              onPressed: () =>
                  unawaited(quietly(ref.read(fbAlertProvider).testSiren)),
            ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final fault in _solved)
            SolvedRow(
              fault,
              key: ValueKey(fault.setting),
              onGone: () => setState(() => _solved.remove(fault)),
            ),
          for (final (i, fault) in faults.indexed) ...[
            if (i > 0) const FbHairline(indent: 60),
            FaultRow(
              fault,
              isFirst: i == 0,
              hint: _hint(l10n, fault.setting),
              onTap: i == 0 ? null : () => unawaited(_fix(fault.setting)),
            ),
          ],
          if (showsFamily) ...[
            const SizedBox(height: 32),
            FamilyArc(
              me: family.me,
              others: [...family.others.where((one) => one.isActive)],
              myState: link.isGone ? FbPersonState.noSignal : FbPersonState.ok,
              isPale: link.isGone,
            ),
          ],
          SizedBox(height: showsFamily ? FbSpace.x4 : 24),
          if (link.isKnown && !link.isGone)
            _LinkRow(
              link,
              others: showsFamily
                  ? const []
                  : [...family.others.where((one) => one.isActive)],
            ),
          if (link.isGone)
            QuietRow(
              l10n.protectionLastDays,
              icon: null,
              onTap: () => unawaited(showLinkDays(context)),
            ),
          FineSettings(settings),
          const SizedBox(height: 20),
          QuietRow(
            l10n.protectionStop,
            icon: FbIcons.pauseCircle,
            iconSize: FbSize.icon,
            onTap: () => unawaited(askToStop(context)),
          ),
          const SizedBox(height: FbSpace.item),
        ],
      ),
    );
  }

  String? _hint(L10n l10n, PhoneSetting setting) => setting == _unchanged
      ? l10n.protectionStill
      : setting == _ofMaker
      ? l10n.protectionMaker
      : null;
}

/// The connection, as far as one may speak of it.
@immutable
class _Link {
  const _Link._(this.state, {required this.isGone});

  factory _Link.of(LinkState? state) => _Link._(
    state,
    isGone:
        state != null &&
        !state.connected &&
        (state.reason == LinkReason.noNetwork ||
            clock.now().difference(state.since) >= _aMoment),
  );

  /// Between two networks it takes a moment, and nobody has to hear of it.
  static const _aMoment = Duration(seconds: 15);

  final LinkState? state;
  final bool isGone;

  bool get isKnown => state != null;
  bool get isConnected => state?.connected ?? false;
  bool get hasNoNetwork => state?.reason == LinkReason.noNetwork;
}

class _LinkRow extends StatelessWidget {
  const _LinkRow(this.link, {required this.others});

  final _Link link;

  /// Shown beside the words, unless they are around the own face already.
  final List<Member> others;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    if (!link.isConnected) {
      return QuietRow(l10n.protectionConnecting, icon: null);
    }
    return QuietRow(
      others.isEmpty ? l10n.protectionConnectedNow : l10n.protectionConnected,
      onTap: () => unawaited(showLinkDays(context)),
      trailing: others.isEmpty
          ? Text(
              context.format.since(link.state!.since),
              style: context.type.caption.copyWith(
                color: context.colors.inkSoft,
              ),
            )
          : ExcludeSemantics(child: facesOf(others)),
    );
  }
}

/// The same page while the protection is stopped: the family is still there, but pale.
class _Stopped extends ConsumerWidget {
  const _Stopped(this.family);

  final FamilyState family;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return FbPage(
      title: l10n.protectionOff,
      subtitle: l10n.protectionOffMeans,
      bottom: FbButton(
        l10n.protectionSwitchOn,
        tall: true,
        onPressed: () => unawaited(quietly(ref.read(fbCoreProvider).resume)),
      ),
      body: Padding(
        padding: const EdgeInsets.only(top: 32),
        child: FamilyArc(
          me: family.me,
          others: [...family.others.where((one) => one.isActive)],
          myState: FbPersonState.paused,
          isPale: true,
        ),
      ),
    );
  }
}
