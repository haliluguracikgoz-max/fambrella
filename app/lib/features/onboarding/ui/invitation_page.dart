import 'dart:async';

import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/features/onboarding/ui/step_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Who invites me, to which family, as what, and what the others will see. Joining shares
/// nothing yet: that is the next page and a decision of its own.
class InvitationPage extends ConsumerStatefulWidget {
  const InvitationPage({required this.code, super.key});

  final String code;

  @override
  ConsumerState<InvitationPage> createState() => _InvitationPageState();
}

class _InvitationPageState extends ConsumerState<InvitationPage> {
  /// Long enough to see one's own face arrive and the others come.
  static const _welcome = Duration(milliseconds: 1500);

  bool _busy = false;
  bool _isGone = false;
  String? _problem;
  FamilyState? _joined;
  Timer? _moment;

  @override
  void dispose() {
    _moment?.cancel();
    super.dispose();
  }

  Future<void> _accept() async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    try {
      final answer = await ref.read(apiProvider).post(
        '/invites/${widget.code}/accept',
        {'mode': ShareMode.off.wire},
      );
      final family = FamilyState.fromJson(answer! as Json);
      ref.read(keptInviteProvider.notifier).forget();
      if (!mounted) return;
      final welcomed = Completer<void>();
      _moment = Timer(_welcome, welcomed.complete);
      setState(() => _joined = family);
      await ref.read(sessionProvider.notifier).reload();
      if (!mounted) return;
      ref.read(activeFamilyProvider.notifier).choose(family.id);
      // So that the next page is there at once.
      ref.listenManual(openSharingProvider, (_, _) {});
      await welcomed.future;
      _enter();
    } on ApiError catch (e) {
      await _onRefused(e);
    }
  }

  Future<void> _onRefused(ApiError e) async {
    if (!mounted) return;
    switch (e.code) {
      case ApiErrorCode.inviteInvalid:
        setState(() => _isGone = true);
      case ApiErrorCode.conflict:
        // Somebody who is in this family already, for example by a second address.
        ref.read(keptInviteProvider.notifier).forget();
        showFbToast(context, context.l10n.onboardingAlreadyIn);
        goOn(context);
      default:
        setState(() {
          _busy = false;
          _problem = e.text(context.l10n);
        });
    }
  }

  /// Joined, but the internet went away before the app knew it.
  Future<void> _tryAgain() async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    try {
      await ref.read(sessionProvider.notifier).reload();
      _enter();
    } on ApiError catch (e) {
      await _onRefused(e);
    }
  }

  void _enter() {
    if (!mounted) return;
    ref.read(activeFamilyProvider.notifier).choose(_joined!.id);
    whenInFront(context, () => context.go(Links.startSharing));
  }

  void _decline() {
    ref.read(keptInviteProvider.notifier).forget();
    if (context.canPop()) {
      context.pop();
    } else {
      goOn(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    final found = ref.watch(invitationProvider(widget.code));
    final invitation = found.valueOrNull;
    // Whoever comes from the page before finds it again, and can still join later.
    final isFirstTime =
        !context.canPop() && ref.watch(stageProvider) == AppStage.noFamily;
    return PopScope(
      canPop: _joined == null && !isFirstTime,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _joined == null) context.go(StartStep.family.path);
      },
      child: _isGone || found.hasValue && invitation == null
          ? _Gone(onLeave: _decline)
          : invitation == null
          ? FbPage(
              body: found.hasError
                  ? FbErrorState(
                      error: found.error!,
                      onRetry: () => ref.invalidate(invitationProvider),
                    )
                  : const Center(child: FbSpinner()),
            )
          : _page(context, invitation),
    );
  }

  Widget _page(BuildContext context, Invitation invitation) {
    final l10n = context.l10n;
    final joined = _joined;
    final name = _myName(invitation);
    return FbUmbrellaPage.high(
      umbrella: joined == null
          ? FbUmbrella(
              places: [
                null,
                FbUmbrellaPlace(
                  id: 'inviter',
                  name: invitation.inviterFirstName,
                  face: (size) => FbAvatar(
                    name: invitation.inviterName,
                    colorIndex: Invitation.inviterColor,
                    size: size,
                  ),
                ),
                FbUmbrellaPlace.free(id: 'place', name: name),
              ],
              lit: 1,
              edge: FbUmbrella.high(context),
            )
          : _everybody(context, invitation, joined),
      bottom: joined == null
          ? YesAndNo(
              yes: l10n.onboardingAccept,
              no: l10n.onboardingDecline,
              busy: _busy,
              onYes: _accept,
              onNo: _decline,
            )
          : _problem == null
          ? null
          : FbButton(l10n.coreRetry, busy: _busy, onPressed: _tryAgain),
      children: [
        AnimatedSwitcher(
          duration: FbMotion.fast,
          layoutBuilder: (now, before) => Stack(children: [...before, ?now]),
          child: joined == null
              ? _Words(invitation: invitation, problem: _problem)
              : SizedBox(
                  key: const ValueKey('joined'),
                  width: double.infinity,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      FbStepTitle(
                        l10n.onboardingJoined(
                          name: context.format.isolate(name),
                        ),
                        subtitle: l10n.onboardingJoinedBody,
                      ),
                      StepProblem(_problem),
                    ],
                  ),
                ),
        ),
      ],
    );
  }

  String _myName(Invitation invitation) {
    final mine = ref.watch(userProvider)?.displayName ?? '';
    final name = mine.isEmpty ? invitation.memberName ?? '' : mine;
    return name.trim().split(RegExp(r'\s+')).first;
  }

  /// My face falls into the ring next to whoever invited me, and the family comes.
  FbUmbrella _everybody(
    BuildContext context,
    Invitation invitation,
    FamilyState family,
  ) {
    final others = family.others;
    final inviter = others.firstWhere(
      (member) => member.firstName == invitation.inviterFirstName,
      orElse: () => others.first,
    );
    final rest = [
      for (final member in others)
        if (member.id != inviter.id) member,
    ].take(3).toList();
    FbUmbrellaPlace place(Member member, {Object? id, bool falls = false}) =>
        FbUmbrellaPlace(
          id: id ?? member.id,
          name: member.firstName,
          falls: falls,
          face: (size) => MemberAvatar(member, size: size, showState: false),
        );
    final before = [for (final member in rest.take(2)) place(member)];
    final after = [for (final member in rest.skip(2)) place(member)];
    final places = [
      if (before.isEmpty) null,
      ...before.reversed,
      place(inviter, id: 'inviter'),
      place(family.me, falls: true),
      ...after,
    ];
    return FbUmbrella(
      places: places,
      lit: before.isEmpty ? 1 : before.length,
      edge: FbUmbrella.high(context),
      face: switch (places.length) {
        3 => 72,
        4 => 60,
        _ => 52,
      },
    );
  }
}

/// What it means to join, in whole sentences.
class _Words extends StatelessWidget {
  const _Words({required this.invitation, required this.problem});

  final Invitation invitation;
  final String? problem;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final role = invitation.role;
    final isCaredFor = role == Role.elder || role == Role.child;
    return Column(
      key: const ValueKey('invited'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FbStepTitle(
          invitation.title(context.format),
          subtitle: invitation.line(context.format),
        ),
        const SizedBox(height: FbSpace.x6),
        Padding(
          padding: FbSpace.page,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: FbSpace.item,
            children: [
              _Line(
                FbIcons.mapPin,
                role == Role.child
                    ? l10n.onboardingSeesLocationChild
                    : l10n.onboardingSeesLocation,
              ),
              _Line(FbIcons.batteryHigh, l10n.onboardingSeesBattery),
              if (isCaredFor) ...[
                _Line(FbIcons.slidersHorizontal, l10n.onboardingAdminsChange),
                _Line(FbIcons.siren, l10n.onboardingAdminsEndSos),
              ],
            ],
          ),
        ),
        if (isCaredFor)
          Padding(
            padding: FbSpace.page.copyWith(top: FbSpace.x4),
            child: Text(
              role == Role.child
                  ? l10n.onboardingToldChild
                  : l10n.onboardingToldElder,
              style: context.type.body.tinted(context.colors.inkSoft),
            ),
          ),
        StepProblem(problem),
      ],
    );
  }
}

class _Line extends StatelessWidget {
  const _Line(this.icon, this.words);

  final IconData icon;
  final String words;

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Icon(icon),
      const SizedBox(width: FbSpace.x4),
      Expanded(child: Text(words, style: context.type.body)),
    ],
  );
}

class _Gone extends StatelessWidget {
  const _Gone({required this.onLeave});

  final VoidCallback onLeave;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbPage(
      onBack: onLeave,
      bottom: FbButton(l10n.coreContinue, onPressed: onLeave),
      body: Center(
        child: FbMessage(
          picture: 'invite',
          title: l10n.coreInviteGone,
          body: l10n.onboardingGoneBody,
        ),
      ),
    );
  }
}
