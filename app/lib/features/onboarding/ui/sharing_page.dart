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

  @override
  void initState() {
    super.initState();
    // Answered already, on the phone before this one.
    ref.listenManual(openSharingProvider, fireImmediately: true, (_, isOpen) {
      if (isOpen.valueOrNull != false || _busy) return;
      Future(() {
        if (mounted) _goOn();
      });
    });
  }

  void _goOn() {
    ref.read(answeredProvider.notifier).add(StartStep.sharing);
    goOn(context);
  }

  /// What the server knows already, by member id: some of it may have arrived before the
  /// internet went away.
  Map<String, ShareMode> get _given => {
    for (final share
        in ref.read(sharesProvider).valueOrNull?.value.items ??
            const <MemberShare>[])
      if (share.mine.isChosen) share.memberId: share.mine.mode,
  };

  /// Exactly for the family, not at all towards somebody who is paid to care, and for
  /// such a person not at all towards the family.
  ShareMode _modeFor(FamilyState family, Member member) =>
      _chosen[member.id] ??
      _given[member.id] ??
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
        title: context.l10n.onboardingShareWith(
          name: context.format.isolate(member.firstName),
        ),
        children: [
          for (final mode in ShareMode.values)
            FbChoiceRow(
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
    final given = _given;
    // Whoever sees the most comes first. If the internet goes away in between, what is
    // missing is off without having been chosen, and the question comes back.
    final answers = {
      for (final mode in ShareMode.values)
        for (final member in family.others)
          if (_modeFor(family, member) == mode && given[member.id] != mode)
            member.id: mode,
    };
    final api = ref.read(apiProvider);
    try {
      await ref.read(sharesProvider.notifier).change(
        (shares) => answers.entries.fold(
          shares,
          (shares, answer) =>
              shares.after(ShareChange(answer.value), memberId: answer.key),
        ),
        () async {
          for (final MapEntry(key: id, value: mode) in answers.entries) {
            await api.put('/families/${family.id}/shares/$id', {
              'mode': mode.wire,
            });
          }
        },
      );
      if (mounted) _goOn();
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
    final isOpen = ref.watch(openSharingProvider);
    final isKnown = isOpen.hasValue || isOpen.hasError;
    if (!_busy && !(isKnown && (isOpen.valueOrNull ?? true))) {
      return const FbPage(hasBack: false, body: Center(child: FbSpinner()));
    }
    ref.watch(sharesProvider);
    final given = _given;
    final others = family?.others ?? const <Member>[];
    final count = [
      for (final member in others)
        if (_modeFor(family!, member) != ShareMode.off) member,
    ].length;
    final admins = [
      for (final member in others)
        if (member.role.managesFamily) member,
    ];
    final tellsAdmins =
        family?.me.role == Role.child &&
        admins.any((admin) {
          final mode = _modeFor(family!, admin);
          return mode != ShareMode.precise && mode != given[admin.id];
        });
    return FbPage(
      // Joining cannot be undone from here, and whoever leaves shares with nobody. Only
      // somebody who was inside before comes from the map.
      hasBack: context.canPop(),
      bottom: family == null
          ? null
          : Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (tellsAdmins) _AdminsTold(admins),
                FbButton(
                  count == 0
                      ? l10n.onboardingShareNone
                      : l10n.onboardingShareSome(n: count),
                  busy: _busy,
                  onPressed: () => _save(family),
                ),
                // Nobody has to wait here for the internet: the map asks again.
                if (_problem != null) ...[
                  const SizedBox(height: FbSpace.x2),
                  FbButton.quiet(
                    l10n.coreNotNow,
                    expand: true,
                    onPressed: _busy ? null : _goOn,
                  ),
                ],
              ],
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

/// What somebody of 13 to 17 has to know before pressing the button. No warning, and no
/// question why.
class _AdminsTold extends StatelessWidget {
  const _AdminsTold(this.admins);

  final List<Member> admins;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: FbSpace.item),
    child: Row(
      children: [
        FbAvatarStack(
          size: 32,
          people: [
            for (final admin in admins)
              (
                name: admin.name,
                colorIndex: admin.colorIndex,
                photoUrl: admin.photoUrl,
              ),
          ],
        ),
        const SizedBox(width: FbSpace.item),
        Expanded(
          child: Semantics(
            liveRegion: true,
            child: Text(
              context.l10n.onboardingAdminsTold,
              style: context.type.caption.tinted(context.colors.inkSoft),
            ),
          ),
        ),
      ],
    ),
  );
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
