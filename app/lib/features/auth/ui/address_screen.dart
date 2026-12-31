import 'dart:async';

import 'package:fambrella/features/auth/data/address.dart';
import 'package:fambrella/features/auth/data/sign_in.dart';
import 'package:fambrella/features/auth/ui/code_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Where the code goes. Also the page for somebody who has to sign in again: the phone
/// knows their address, and SOS is there all the while.
class AddressScreen extends ConsumerStatefulWidget {
  const AddressScreen({super.key});

  @override
  ConsumerState<AddressScreen> createState() => _AddressScreenState();
}

class _AddressScreenState extends ConsumerState<AddressScreen> {
  /// Long enough not to talk into somebody's typing.
  static const _rest = Duration(milliseconds: 700);

  late final TextEditingController _email;
  Timer? _typing;

  /// Offered below the field, never put in by itself.
  String? _better;
  String? _error;
  ApiError? _problem;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    final sent = ref.read(sentCodeProvider);
    _email = TextEditingController(text: sent?.email ?? _known(ref.read));
    // The app was closed while its owner looked for the code: go on there.
    if (sent != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _toCode());
    }
  }

  @override
  void dispose() {
    _typing?.cancel();
    _email.dispose();
    super.dispose();
  }

  void _toCode() {
    if (!mounted) return;
    whenInFront(context, () => unawaited(context.push(CodeScreen.path)));
  }

  /// The address of whoever this phone belongs to, when they have to sign in again.
  static String? _known(T Function<T>(ProviderListenable<T>) read) =>
      switch (read(sessionProvider)) {
        SignedOut(:final before?) => before.email,
        _ => null,
      };

  void _onTyped(String _) {
    _typing?.cancel();
    _typing = Timer(_rest, () {
      if (mounted) setState(() => _better = betterAddress(_email.text));
    });
    if (_better == null && _error == null && _problem == null) return;
    setState(() => _better = _error = _problem = null);
  }

  void _use(String address) {
    _typing?.cancel();
    _email.value = TextEditingValue(
      text: address,
      selection: TextSelection.collapsed(offset: address.length),
    );
    setState(() => _better = _error = _problem = null);
  }

  Future<void> _submit() async {
    _typing?.cancel();
    final address = _email.text.trim();
    final better = betterAddress(address);
    // Nobody should wait for a code that went to a wrong address. Whoever sends once more
    // with the offer in sight means what they typed.
    final isOffered = better == null || better == _better;
    if (!isAddress(address) || !isOffered) {
      setState(() {
        _better = better;
        _error = isAddress(address) ? null : context.l10n.authEmailInvalid;
      });
      return;
    }
    setState(() {
      _busy = true;
      _problem = null;
    });
    try {
      await ref.read(sentCodeProvider.notifier).sendCode(address);
      _toCode();
    } on ApiError catch (e) {
      if (mounted) setState(() => _problem = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _leavePhone() async {
    final l10n = context.l10n;
    final yes = await confirmFb(
      context,
      title: l10n.authLeaveTitle,
      message: l10n.authLeaveBody,
      action: l10n.coreSignOut,
      destructive: true,
    );
    if (!yes) return;
    await ref.read(sessionProvider.notifier).signOut();
    // Not here, where the address still stands in the field.
    if (!mounted) return;
    whenInFront(context, () => context.go(Links.welcome));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final isAgain = _known(ref.watch) != null;
    return FbPage(
      hasBack: !isAgain,
      actions: [if (isAgain) const SosRing()],
      bottom: FbButton(l10n.authSendCode, busy: _busy, onPressed: _submit),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          FbStepTitle(
            isAgain ? l10n.authAgainTitle : l10n.authEmailTitle,
            subtitle: l10n.authEmailBody,
          ),
          const SizedBox(height: FbSpace.x6),
          // Whoever sees nothing would not know why nothing was sent.
          FbReveal(
            news: _better ?? _error ?? _problem,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _field(context),
                _belowField(context, isAgain: isAgain),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _field(BuildContext context) => Padding(
    padding: FbSpace.page,
    child: AutofillGroup(
      child: FbTextField(
        controller: _email,
        spokenLabel: context.l10n.authEmailTitle,
        hint: context.l10n.authEmailHint,
        error: _error,
        autofocus: true,
        keyboardType: TextInputType.emailAddress,
        textInputAction: TextInputAction.send,
        textCapitalization: TextCapitalization.none,
        textDirection: TextDirection.ltr,
        autofillHints: const [AutofillHints.email],
        inputFormatters: [FilteringTextInputFormatter.deny(RegExp(r'\s'))],
        onChanged: _onTyped,
        onSubmitted: (_) => _submit(),
      ),
    ),
  );

  /// One thing at a time.
  Widget _belowField(BuildContext context, {required bool isAgain}) {
    final l10n = context.l10n;
    final better = _better;
    final problem = _problem;
    return Padding(
      padding: FbSpace.page.copyWith(top: 8),
      child: better != null
          ? LinkedLine(
              l10n.authDidYouMean(address: context.format.address(better)),
              links: {'better': () => _use(better)},
            )
          : problem != null
          ? LinkedLine(problem.text(l10n))
          : isAgain
          ? LinkedLine(l10n.authLeave, links: {'leave': _leavePhone})
          : const SizedBox.shrink(),
    );
  }
}
