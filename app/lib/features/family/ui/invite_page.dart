import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/features/family/data/family_calls.dart';
import 'package:fambrella/features/family/data/invites.dart';
import 'package:fambrella/features/family/ui/actions_sheet.dart';
import 'package:fambrella/features/family/ui/ending.dart';
import 'package:fambrella/features/family/ui/family_words.dart';
import 'package:fambrella/features/family/ui/invite_who_page.dart';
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
  late final Set<String> _before;
  bool _isGuardian = false;

  /// Pressed again after a lost answer it is the same invitation.
  String _nextId = const Uuid().v4();

  @override
  void initState() {
    super.initState();
    _before = {
      ...?ref.read(familyNowProvider)?.active.map((member) => member.id),
    };
  }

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
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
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
    final newcomer = invite == null && member == null
        ? family?.active.firstWhereOrNull(
            (member) => !_before.contains(member.id),
          )
        : null;
    if (member?.isActive ?? false) return _Joined(member!);
    if (newcomer != null) return _Joined(newcomer);
    if (invite == null && (answer == null || member == null)) {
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
                if (open != null)
                  FbButton(
                    l10n.familySend,
                    icon: FbIcons.shareNetwork,
                    onPressed: () => unawaited(_share(open)),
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

  Future<void> _share(Invite invite) {
    final l10n = context.l10n;
    final family = ref.read(familyNowProvider)?.name ?? '';
    return quietly(
      () => SharePlus.instance.share(
        ShareParams(
          text: l10n.familyShareText(
            family: Invitation.inSentence(family, l10n),
            url: invite.url,
            code: spelledCode(invite.code),
          ),
        ),
      ),
    );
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
          final isGone = member == null
              ? await withdrawInvite(context, ref, invite!)
              : await removeMember(context, ref, member);
          if (!isGone || !mounted) return;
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
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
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
            label: '${l10n.coreCodeField}: ${invite.code.split('').join(' ')}',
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

/// The page is often still open when the other phone has read the code.
class _Joined extends ConsumerWidget {
  const _Joined(this.member);

  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final isNew = ref.watch(stageProvider) == AppStage.setup;
    return FbPage(
      hasBack: false,
      bottom: FbButton(
        l10n.coreContinue,
        onPressed: () => isNew ? context.go(Links.start) : fbGoBack(context),
      ),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(32, 0, 32, 48),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            spacing: FbSpace.x6,
            children: [
              MemberAvatar(member, size: 96, showState: false),
              Semantics(
                header: true,
                liveRegion: true,
                child: Text(
                  l10n.familyHasJoined(
                    name: context.format.isolate(member.name),
                  ),
                  textAlign: TextAlign.center,
                  style: context.type.title,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
