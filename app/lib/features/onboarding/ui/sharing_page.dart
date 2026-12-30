import 'dart:async';

import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/features/onboarding/ui/step_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Konumunu kim görsün?", right after joining. Until somebody answers here, nobody sees
/// them: they have joined with sharing off.
class SharingPage extends ConsumerStatefulWidget {
  const SharingPage({super.key});

  @override
  ConsumerState<SharingPage> createState() => _SharingPageState();
}

class _SharingPageState extends ConsumerState<SharingPage> {
  /// What the person has changed on this page.
  final _chosen = <String, ShareMode>{};
  bool _busy = false;
  String? _problem;

  /// Exactly for the family, not at all towards somebody who is paid to care, and for
  /// such a person not at all towards the family.
  ShareMode _modeFor(FamilyState family, Member member) =>
      _chosen[member.id] ??
      (family.me.role == Role.caregiver || member.role == Role.caregiver
          ? ShareMode.off
          : ShareMode.precise);

  void _set(Member member, ShareMode mode) => setState(() {
    _chosen[member.id] = mode;
    _problem = null;
  });

  Future<void> _choose(Member member, ShareMode now) async {
    final mode = await showFbSheet<ShareMode>(
      context,
      builder: (context) => FbSheet(
        title: context.l10n.onboardingShareWith(name: member.firstName),
        children: [
          for (final mode in ShareMode.values)
            FbRadioRow(
              title: _words(context.l10n, mode),
              subtitle: switch (mode) {
                ShareMode.precise => context.l10n.onboardingPreciseMeans,
                ShareMode.approximate =>
                  context.l10n.onboardingApproximateMeans,
                ShareMode.off => context.l10n.onboardingOffMeans,
              },
              selected: mode == now,
              onTap: () => Navigator.of(context).pop(mode),
            ),
        ],
      ),
    );
    if (mode != null && mounted) _set(member, mode);
  }

  Future<void> _save(FamilyState family) async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    final api = ref.read(apiProvider);
    try {
      // Some may have been sent before the app was closed.
      final answer = await api.get('/families/${family.id}/shares');
      final before = {
        for (final share in readList(answer, MemberShare.fromJson))
          share.memberId: share.mine.mode,
      };
      for (final member in family.others) {
        final mode = _modeFor(family, member);
        if (mode == before[member.id]) continue;
        await api.put('/families/${family.id}/shares/${member.id}', {
          'mode': mode.wire,
        });
      }
      ref.invalidate(sharesProvider);
      ref.read(openSharingProvider.notifier).answered();
      if (mounted) goOn(context);
    } on ApiError catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _problem = e.text(context.l10n);
        });
      }
    }
  }

  static String _words(L10n l10n, ShareMode mode) => switch (mode) {
    ShareMode.precise => l10n.onboardingPrecise,
    ShareMode.approximate => l10n.onboardingApproximate,
    ShareMode.off => l10n.onboardingOff,
  };

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final count = [
      for (final member in family?.others ?? const <Member>[])
        if (_modeFor(family!, member) != ShareMode.off) member,
    ].length;
    return FbPage(
      // Joining cannot be undone from here. Whoever leaves shares with nobody.
      hasBack: false,
      bottom: family == null
          ? null
          : FbButton(
              count == 0
                  ? l10n.onboardingShareNone
                  : l10n.onboardingShareSome(n: count),
              busy: _busy,
              onPressed: () => _save(family),
            ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          FbStepTitle(
            l10n.onboardingShareTitle,
            subtitle: l10n.onboardingShareBody,
          ),
          const SizedBox(height: FbSpace.x4),
          FbData(
            value: ref.watch(familyProvider),
            onRetry: () => ref.invalidate(familyProvider),
            builder: (context, family) => FbGroup.people(
              footer: family.me.role == Role.child
                  ? l10n.onboardingShareChild
                  : null,
              children: [
                for (final member in family.others)
                  _PersonRow(
                    member: member,
                    mode: _modeFor(family, member),
                    words: _words(l10n, _modeFor(family, member)),
                    onMode: (mode) => _set(member, mode),
                    onTap: () =>
                        unawaited(_choose(member, _modeFor(family, member))),
                  ),
              ],
            ),
          ),
          StepProblem(_problem),
        ],
      ),
    );
  }
}

/// The switch for on and off, the row for everything in between.
class _PersonRow extends StatelessWidget {
  const _PersonRow({
    required this.member,
    required this.mode,
    required this.words,
    required this.onMode,
    required this.onTap,
  });

  final Member member;
  final ShareMode mode;
  final String words;
  final ValueChanged<ShareMode> onMode;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    void toggle() =>
        onMode(mode == ShareMode.off ? ShareMode.precise : ShareMode.off);
    return FbRow(
      leading: MemberAvatar(member, showState: false),
      title: member.name,
      strong: true,
      subtitle: words,
      onTap: onTap,
      trailing: GestureDetector(
        behavior: HitTestBehavior.opaque,
        excludeFromSemantics: true,
        onTap: toggle,
        child: SizedBox(
          width: 56,
          height: FbSize.touch,
          child: Align(
            alignment: AlignmentDirectional.centerEnd,
            child: Semantics(
              label: member.name,
              child: FbSwitch(
                value: mode != ShareMode.off,
                onChanged: (_) => toggle(),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
