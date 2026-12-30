import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/sharing/data/share_span.dart';
import 'package:fambrella/features/sharing/ui/what_they_see.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Nermin seni nasıl görsün?", or the same question about everybody. The map shows
/// what they will see, and the button says the whole decision.
class SharePage extends ConsumerStatefulWidget {
  const SharePage({this.memberId, this.mode, super.key});

  /// Null asks about everybody.
  final String? memberId;

  /// Chosen from the start, instead of what counts now.
  final ShareMode? mode;

  @override
  ConsumerState<SharePage> createState() => _SharePageState();
}

class _SharePageState extends ConsumerState<SharePage> {
  late ShareMode? _mode = widget.mode;
  ShareSpan? _span;
  bool _isBusy = false;
  String? _problem;

  bool get _isForAll => widget.memberId == null;

  void _choose(ShareMode mode) => setState(() {
    _mode = mode;
    _problem = null;
  });

  void _last(ShareSpan span) => setState(() {
    _span = span;
    _problem = null;
  });

  Future<void> _pickTime(ShareSpan span) async {
    final now = clock.now();
    final end = span.endAt(now) ?? now.add(const Duration(hours: 2));
    final time = await showFbTimePicker(
      context,
      initial: TimeOfDay.fromDateTime(end),
      title: context.l10n.sharingUntilWhen,
    );
    if (time == null || !mounted) return;
    final chosen = clock.now();
    _last(ShareSpan.until(nextTime(time, chosen), chosen));
  }

  Future<void> _save(ShareMode mode, ShareSpan span) async {
    setState(() {
      _isBusy = true;
      _problem = null;
    });
    try {
      await ref
          .read(shareSwitchProvider)
          .set(
            ShareChange(mode, until: span.endAt(clock.now())),
            memberId: widget.memberId,
          );
      if (mounted) fbGoBack(context);
    } on ApiError catch (e) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _problem = context.l10n.sharingNotSaved(why: e.text(context.l10n));
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final read = ref.watch(sharesProvider);
    final shares = read.hasError ? null : read.valueOrNull?.value;
    final family = ref.watch(familyNowProvider);
    final about = [
      for (final share in shares?.items ?? const <MemberShare>[])
        if (_isForAll || share.memberId == widget.memberId) share,
    ];
    final isReady = family != null && about.isNotEmpty;
    return FbLiveBuilder(
      builder: (context) {
        final now = clock.now();
        final before = _settingOf(about, now);
        final mode = _mode ?? before?.mode;
        return FbMapPage.panel(
          map: (padding) => WhatTheySee(mode: mode, padding: padding),
          panel: isReady
              ? _question(context, family, about, mode, before, now)
              : FbMapPanel(
                  children: [
                    FbData(
                      value: family == null && !read.hasError
                          ? const AsyncLoading<Cached<Shares>>()
                          : read,
                      onRetry: () => ref.invalidate(sharesProvider),
                      skeleton: const _Skeleton(),
                      // Somebody who has left the family in the meantime.
                      builder: (_, _) => const FbGone(),
                    ),
                  ],
                ),
        );
      },
    );
  }

  Widget _question(
    BuildContext context,
    FamilyState family,
    List<MemberShare> about,
    ShareMode? mode,
    ({ShareMode mode, ShareSpan span})? before,
    DateTime now,
  ) {
    final l10n = context.l10n;
    final format = context.format;
    final other = _isForAll ? null : family.member(about.single.memberId);
    final name = format.isolate(other?.name ?? '');
    // Afterwards the earlier setting returns. Where that is the same, there is no end.
    final canEnd =
        mode != null && about.any((share) => share.mine.mode != mode);
    final span = !canEnd
        ? const ForGood()
        : _span ?? (mode == before?.mode ? before!.span : const ForGood());
    final change = mode == null
        ? null
        : ShareChange(mode, until: span.endAt(now));

    bool limits(MemberShare share) =>
        change != null &&
        (family.member(share.memberId)?.role.managesFamily ?? false) &&
        share.mine.isLimitedBy(change.appliedTo(share.mine));
    final tellsAdmins = family.me.role == Role.child && about.any(limits);
    final isNew =
        change != null &&
        about.any((share) => !share.mine.isLike(change.appliedTo(share.mine)));

    return FbMapPanel(
      title: other == null
          ? l10n.sharingAskAll
          : l10n.sharingAskOne(name: name),
      bottom: [
        if (tellsAdmins)
          _AdminsHear([
            for (final member in family.members)
              if (member.isActive && member.role.managesFamily) member,
          ]),
        if (_problem case final problem?)
          Padding(
            padding: FbSpace.page.copyWith(top: FbSpace.margin),
            child: Semantics(
              liveRegion: true,
              child: Text(
                problem,
                style: context.type.body.tinted(context.colors.sosText),
              ),
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
          child: FbButton(
            format.shareDecision(
              mode ?? ShareMode.precise,
              span,
              isForAll: _isForAll,
            ),
            busy: _isBusy,
            onPressed: isNew || tellsAdmins ? () => _save(mode!, span) : null,
          ),
        ),
      ],
      children: [
        if (other != null && about.single.theirs == ShareMode.off)
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
            child: Text(
              l10n.sharingTheirsIsOff(name: name),
              style: context.type.body.tinted(context.colors.inkSoft),
            ),
          ),
        for (final choice in ShareMode.values)
          FbChoiceRow(
            title: switch (choice) {
              ShareMode.precise => l10n.sharingPrecise,
              ShareMode.approximate => l10n.coreApproximate,
              ShareMode.off => l10n.sharingOff,
            },
            subtitle: _meaning(l10n, choice),
            selected: choice == mode,
            onTap: () => _choose(choice),
          ),
        AnimatedSize(
          duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
          curve: FbMotion.ease,
          alignment: Alignment.topCenter,
          // Without anything to return to there is nothing to choose.
          child: canEnd
              ? Padding(
                  padding: const EdgeInsets.only(top: FbSpace.item),
                  child: _Spans(
                    chosen: span,
                    now: now,
                    onChosen: _last,
                    onPick: () => unawaited(_pickTime(span)),
                  ),
                )
              : const SizedBox(width: double.infinity),
        ),
      ],
    );
  }

  String _meaning(L10n l10n, ShareMode mode) {
    final who = _isForAll ? 'all' : 'one';
    return switch (mode) {
      ShareMode.precise => l10n.sharingPreciseMeans(who: who),
      ShareMode.approximate => l10n.sharingApproximateMeans(who: who),
      ShareMode.off => l10n.sharingOffMeans(who: who),
    };
  }
}

/// What counts now towards all of [shares]. Null when it is not the same for all.
({ShareMode mode, ShareSpan span})? _settingOf(
  List<MemberShare> shares,
  DateTime now,
) {
  if (shares.isEmpty) return null;
  final first = shares.first.mine;
  if (shares.any((share) => !share.mine.isLike(first))) return null;
  return (mode: first.now, span: ShareSpan.until(first.ends, now));
}

/// For how long. Afterwards the earlier setting returns.
class _Spans extends StatelessWidget {
  const _Spans({
    required this.chosen,
    required this.now,
    required this.onChosen,
    required this.onPick,
  });

  final ShareSpan chosen;
  final DateTime now;
  final ValueChanged<ShareSpan> onChosen;
  final VoidCallback onPick;

  @override
  Widget build(BuildContext context) {
    final format = context.format;
    final offered = [
      const ForGood(),
      const ForHours(1),
      UntilNamed(NamedEnd.nextAt(now)),
      const ForHours(4),
    ];
    final index = offered.indexOf(chosen);
    Widget offer(ShareSpan span) => FbChip(
      label: format.shareSpan(span),
      selected: span == chosen,
      onTap: () => onChosen(span),
    );
    return FbChipRow(
      // "Saat seç" stands fourth, and says the time once there is one.
      chosen: switch (index) {
        < 0 => 3,
        3 => 4,
        _ => index,
      },
      children: [
        for (final span in offered.take(3)) offer(span),
        FbChip(
          label: index < 0
              ? format.shareSpan(chosen)
              : context.l10n.sharingPickTime,
          selected: index < 0,
          onTap: onPick,
        ),
        offer(offered.last),
      ],
    );
  }
}

/// What a child reads before it shows less to an admin. No warning, and no question why.
class _AdminsHear extends StatelessWidget {
  const _AdminsHear(this.admins);

  final List<Member> admins;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
    child: Row(
      spacing: FbSpace.item,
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
        Expanded(
          child: Semantics(
            liveRegion: true,
            child: Text(
              context.l10n.sharingAdminsHear,
              style: context.type.body,
            ),
          ),
        ),
      ],
    ),
  );
}

/// A title and three choices.
class _Skeleton extends StatelessWidget {
  const _Skeleton();

  @override
  Widget build(BuildContext context) => FbSkeletonPulse(
    child: Padding(
      padding: const EdgeInsets.fromLTRB(20, 10, 20, 40),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const FbSkeleton(width: 260, height: 22, radius: 11),
          const SizedBox(height: 16),
          for (final width in const [150.0, 210.0, 180.0])
            SizedBox(
              height: 66,
              child: Row(
                spacing: 16,
                children: [
                  const FbSkeleton.circle(24),
                  Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 10,
                    children: [
                      const FbSkeleton(width: 90),
                      FbSkeleton(width: width, height: 10),
                    ],
                  ),
                ],
              ),
            ),
        ],
      ),
    ),
  );
}
