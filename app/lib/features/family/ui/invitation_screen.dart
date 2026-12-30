import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

final _invitationProvider = FutureProvider.autoDispose.family<Json, String>(
  (ref, code) async =>
      await ref.watch(apiProvider).public('GET', '/invites/$code') as Json,
);

/// Somebody opened an invitation, signed in or not.
class InvitationScreen extends ConsumerStatefulWidget {
  const InvitationScreen({required this.code, super.key});

  final String code;

  @override
  ConsumerState<InvitationScreen> createState() => _InvitationScreenState();
}

class _InvitationScreenState extends ConsumerState<InvitationScreen> {
  bool _busy = false;

  Future<void> _accept() async {
    setState(() => _busy = true);
    try {
      final answer = await ref.read(apiProvider).post(
        '/invites/${widget.code}/accept',
        {'shareWith': 'all', 'mode': 'precise'},
      );
      final family = FamilyState.fromJson(answer! as Json);
      await ref.read(sessionProvider.notifier).reload();
      ref.read(activeFamilyProvider.notifier).choose(family.id);
      if (mounted) context.go(Links.home);
    } on ApiError catch (e) {
      if (mounted) showFbToast(context, e.text(context.l10n));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final invitation = ref.watch(_invitationProvider(widget.code));
    final isSignedIn = ref.watch(sessionProvider) is SignedIn;
    final gone = FbGone(
      title: l10n.familyInvitationGone,
      body: l10n.familyInvitationGoneBody,
    );
    final isValid = invitation.valueOrNull?.flag('valid') ?? false;
    return FbPage(
      bottom: !isValid
          ? null
          : isSignedIn
          ? FbButton(l10n.familyAccept, busy: _busy, onPressed: _accept)
          : FbButton(
              l10n.familySignInFirst,
              onPressed: () => context.push(Links.signIn),
            ),
      body: invitation.when(
        loading: () => const Center(child: FbSpinner()),
        error: (error, _) => error is ApiError && !error.isTemporary
            ? gone
            : FbErrorState(
                error: error,
                onRetry: () => ref.invalidate(_invitationProvider),
              ),
        data: (json) => json.flag('valid')
            ? FbMessage(
                picture: 'invite',
                title: l10n.familyInvitationTitle,
                body: l10n.familyInvitationBody(
                  name: json.str('inviterName'),
                  family: json.str('familyName'),
                ),
              )
            : gone,
      ),
    );
  }
}
