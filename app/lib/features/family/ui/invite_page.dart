import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/features/family/data/family_calls.dart';
import 'package:fambrella/features/family/data/invites.dart';
import 'package:fambrella/features/family/ui/actions_sheet.dart';
import 'package:fambrella/features/family/ui/ending.dart';
import 'package:fambrella/features/family/ui/family_words.dart';
import 'package:fambrella/features/family/ui/invite_who_page.dart';
import 'package:fambrella/features/family/ui/joined_page.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';
import 'package:uuid/uuid.dart';

/// "Selin için yer hazır": one way each for somebody next to me, on the phone and far
/// away.
class InvitePage extends ConsumerStatefulWidget {
  const InvitePage(this.id, {this.fresh, super.key});

  /// Of the member a place is kept for: their invitation may be renewed or end while the
  /// place stays. Of the invitation itself when it has no name.
  final String id;

  /// As it was prepared a moment ago, until the list has it.
  final Invite? fresh;

  @override
  ConsumerState<InvitePage> createState() => _InvitePageState();
}

class _InvitePageState extends ConsumerState<InvitePage> with FbSending {
  late Invite? _fresh = widget.fresh;
  DateTime _freshSince = clock.now();

  /// Whoever comes with an invitation without a name is somebody who was not here.
  Set<String>? _before;
  bool _isGuardian = false;

  /// Android's share sheet was open for this invitation.
  bool _wasShared = false;

  /// Pressed again after a lost answer it is the same invitation.
  String _nextId = const Uuid().v4();

  Future<void> _renew(Member member) async {
    final isPrepared = await send(() async {
      _fresh = await ref
          .read(familyCallsProvider)
          .inviteAgain(member, id: _nextId);
    });
    if (isPrepared && mounted) {
      setState(() {
        _freshSince = clock.now();
        _nextId = const Uuid().v4();
        _isGuardian = false;
        _wasShared = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final family = ref.watch(familyNowProvider);
    if (family != null) {
      _before ??= {for (final member in family.active) member.id};
    }
    final list = ref.watch(invitesProvider);
    final answer = list.valueOrNull;
    final member = family?.member(widget.id);
    final listed = answer?.value.firstWhereOrNull(
      (invite) => member == null
          ? invite.id == widget.id
          : invite.memberId == member.id,
    );
    // The list may still be from before the invitation was made.
    final isNewer = answer != null && answer.at.isAfter(_freshSince);
    final invite = isNewer ? listed : _fresh ?? listed;
    final hasCome = member != null
        ? (member.isActive ? member : null)
        : invite == null
        ? family?.active.firstWhereOrNull(
            (member) => !_before!.contains(member.id),
          )
        : null;
    return AnimatedSwitcher(
      duration: context.reduceMotion ? Duration.zero : FbUmbrella.move,
      // As from page to page: the new one soon covers the old one, and the umbrella
      // takes its time.
      switchInCurve: const Interval(0, 0.4, curve: FbMotion.ease),
      switchOutCurve: const Threshold(0),
      child: hasCome == null
          ? KeyedSubtree(
              key: const ValueKey('invitation'),
              child: _invitation(context, list, member, invite),
            )
          : JoinedPage(family!, hasCome, key: ValueKey(hasCome.id)),
    );
  }

  Widget _invitation(
    BuildContext context,
    AsyncValue<Cached<List<Invite>>> list,
    Member? member,
    Invite? invite,
  ) {
    final l10n = context.l10n;
    if (invite == null && (!list.hasValue || member == null)) {
      return FbPage(
        body: FbData(
          value: list,
          onRetry: ref.read(invitesProvider.notifier).refresh,
          builder: (_, _) => FbGone(title: l10n.familyInviteGone),
        ),
      );
    }
    // Right after the family was made this page belongs to the first minutes.
    final isNew = ref.watch(stageProvider) == AppStage.setup;
    void goOn() => context.go(Links.start);
    return PopScope(
      canPop: !isNew,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) goOn();
      },
      child: FbLiveBuilder(
        builder: (context) {
          final open = invite != null && invite.isOpen ? invite : null;
          // The next step is the filled button then. Both stay where they are.
          final isNext = isNew && _wasShared && open != null;
          void share() => unawaited(_share(open!));
          return FbPage(
            title: open == null
                ? l10n.familyInviteOver
                : member == null
                ? l10n.familyInviteReady
                : l10n.familyPlaceReady(
                    name: context.format.isolate(member.name),
                  ),
            subtitle: open != null
                ? inviteTerms(l10n, open)
                : member == null
                ? l10n.familyInviteOverNameless
                : l10n.familyInviteOverBody(
                    name: context.format.isolate(member.name),
                  ),
            hasBack: !isNew,
            actions: [
              FbIconButton(
                FbIcons.dotsThree,
                label: l10n.coreMore,
                onPressed: () => unawaited(_more(member, invite)),
              ),
            ],
            bottom: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (open == null && member?.role == Role.child)
                  GuardianTick(
                    isTicked: _isGuardian,
                    onChanged: (value) => setState(() => _isGuardian = value),
                  ),
                if (problem case final problem?)
                  Padding(
                    padding: const EdgeInsets.only(bottom: FbSpace.item),
                    child: FbProblem(problem),
                  ),
                if (isNext)
                  FbButton.outline(
                    l10n.familySend,
                    icon: FbIcons.shareNetwork,
                    onPressed: share,
                  )
                else if (open != null)
                  FbButton(
                    l10n.familySend,
                    icon: FbIcons.shareNetwork,
                    onPressed: share,
                  )
                else
                  FbButton(
                    l10n.familyInviteAgain,
                    busy: isSending,
                    onPressed: member == null
                        ? () => context.pushReplacement(Links.inviteSomebody)
                        : member.role != Role.child || _isGuardian
                        ? () => unawaited(_renew(member))
                        : null,
                  ),
                if (isNew) ...[
                  const SizedBox(height: FbSpace.x2),
                  if (isNext)
                    FbButton(l10n.coreContinue, onPressed: goOn)
                  else
                    FbButton.quiet(
                      l10n.coreContinue,
                      expand: true,
                      onPressed: goOn,
                    ),
                ],
              ],
            ),
            body: open == null ? const SizedBox.shrink() : _Ways(open),
          );
        },
      ),
    );
  }

  Future<void> _share(Invite invite) async {
    final l10n = context.l10n;
    final family = ref.read(familyNowProvider)?.name ?? '';
    await quietly(() async {
      await SharePlus.instance.share(
        ShareParams(
          text: l10n.familyShareText(
            family: Invitation.inSentence(family, l10n),
            url: invite.url,
            code: spelledCode(invite.code),
          ),
        ),
      );
      if (mounted) setState(() => _wasShared = true);
    });
  }

  Future<void> _more(Member? member, Invite? invite) {
    final l10n = context.l10n;
    return showActions(context, [
      if (member != null)
        (
          icon: FbIcons.user,
          title: l10n.familyDetails,
          isRed: false,
          act: () => context.push(Links.person(member.id)),
        ),
      (
        icon: FbIcons.trash,
        title: l10n.familyWithdraw,
        isRed: true,
        act: () async {
          final ending = member == null
              ? withdrawInvite(context, ref, invite!)
              : removeMember(context, ref, member);
          if (!await ending || !mounted) return;
          ref.read(stageProvider) == AppStage.setup
              ? context.go(Links.start)
              : fbGoBack(context);
        },
      ),
    ]);
  }
}

/// `K7M 4XP`: two groups are easier to say and to type.
String spelledCode(String code) {
  final middle = code.length ~/ 2;
  return '${code.substring(0, middle)} ${code.substring(middle)}';
}

class _Ways extends StatelessWidget {
  const _Ways(this.invite);

  final Invite invite;

  static const _card = 216.0;
  static const _qr = 174.0;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    // Dark on white in the dark theme, too: many cameras read nothing else.
    const day = FbColors.light;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 36, 20, 0),
      child: Column(
        spacing: FbSpace.group,
        children: [
          Semantics(
            image: true,
            label: l10n.familyQr,
            child: Container(
              width: _card,
              height: _card,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: day.card,
                borderRadius: BorderRadius.circular(FbRadius.sheet),
                boxShadow: [fbShadow(context)],
              ),
              child: ExcludeSemantics(
                child: QrImageView(
                  data: invite.url,
                  size: _qr,
                  padding: EdgeInsets.zero,
                  eyeStyle: QrEyeStyle(
                    eyeShape: QrEyeShape.square,
                    color: day.ink,
                  ),
                  dataModuleStyle: QrDataModuleStyle(
                    dataModuleShape: QrDataModuleShape.square,
                    color: day.ink,
                  ),
                ),
              ),
            ),
          ),
          Semantics(
            label: l10n.familyCodeSpoken(code: invite.code.split('').join(' ')),
            excludeSemantics: true,
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                spelledCode(invite.code),
                textDirection: TextDirection.ltr,
                maxLines: 1,
                style: context.type.display.tabular.copyWith(letterSpacing: 4),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
