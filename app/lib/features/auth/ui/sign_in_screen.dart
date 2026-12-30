import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// First the address, then the six digits. One page, so that going back keeps both.
class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key});

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen> {
  /// The server sends one code per minute.
  static const _pause = Duration(seconds: 60);

  final _email = TextEditingController();
  final _code = TextEditingController();
  bool _askForCode = false;
  bool _busy = false;
  String? _error;
  DateTime? _nextCodeAt;

  @override
  void dispose() {
    _email.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on ApiError catch (e) {
      if (mounted) setState(() => _error = e.text(context.l10n));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sendCode() async {
    final email = _email.text.trim();
    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]{2,}$').hasMatch(email)) {
      setState(() => _error = context.l10n.authEmailInvalid);
      return;
    }
    await _run(() async {
      try {
        await ref.read(sessionProvider.notifier).requestCode(email);
      } on ApiError catch (e) {
        // Asked a moment ago: the code from then is still good.
        if (e.code != ApiErrorCode.rateLimited) rethrow;
      }
      if (!mounted) return;
      if (_askForCode) showFbToast(context, context.l10n.authResent);
      setState(() {
        _askForCode = true;
        _nextCodeAt = clock.now().add(_pause);
      });
    });
  }

  Future<void> _verify(String code) => _run(() async {
    try {
      await ref
          .read(sessionProvider.notifier)
          .signIn(email: _email.text, code: code);
    } on ApiError {
      _code.clear();
      rethrow;
    }
  });

  void _back() {
    if (!_askForCode) return fbGoBack(context);
    _code.clear();
    setState(() {
      _askForCode = false;
      _error = null;
    });
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_askForCode,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) _back();
    },
    child: _askForCode ? _codePage(context) : _emailPage(context),
  );

  Widget _emailPage(BuildContext context) {
    final l10n = context.l10n;
    return FbPage(
      key: const ValueKey('email'),
      title: l10n.authEmailTitle,
      subtitle: l10n.authEmailBody,
      onBack: _back,
      bottom: FbButton(l10n.authSendCode, busy: _busy, onPressed: _sendCode),
      body: Padding(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
        child: AutofillGroup(
          child: FbTextField(
            controller: _email,
            label: l10n.authEmailField,
            error: _error,
            autofocus: true,
            keyboardType: TextInputType.emailAddress,
            textInputAction: TextInputAction.send,
            autofillHints: const [AutofillHints.email],
            onChanged: (_) {
              if (_error != null) setState(() => _error = null);
            },
            onSubmitted: (_) => _sendCode(),
          ),
        ),
      ),
    );
  }

  Widget _codePage(BuildContext context) {
    final l10n = context.l10n;
    return FbPage(
      key: const ValueKey('code'),
      title: l10n.authCodeTitle,
      subtitle: l10n.authCodeBody(email: _email.text.trim()),
      onBack: _back,
      body: Padding(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FbCodeField(
              controller: _code,
              error: _error,
              enabled: !_busy,
              autofocus: true,
              onCompleted: _verify,
            ),
            const SizedBox(height: FbSpace.x6),
            if (_busy)
              const Center(child: FbSpinner())
            else
              FbLiveBuilder(
                every: const Duration(seconds: 1),
                builder: (context) {
                  final wait = _nextCodeAt!.difference(clock.now());
                  return FbButton.outline(
                    wait > Duration.zero
                        ? l10n.authResendIn(
                            time: context.format.countdown(wait),
                          )
                        : l10n.authResend,
                    onPressed: wait > Duration.zero ? null : _sendCode,
                  );
                },
              ),
            const SizedBox(height: FbSpace.x2),
            FbButton.quiet(
              l10n.authOtherEmail,
              onPressed: _busy ? null : _back,
            ),
            const SizedBox(height: FbSpace.item),
            Text(
              l10n.authNoMail,
              textAlign: TextAlign.center,
              style: context.type.caption.tinted(context.colors.inkSoft),
            ),
          ],
        ),
      ),
    );
  }
}
