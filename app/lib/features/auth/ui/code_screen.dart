import 'dart:async';

import 'package:fambrella/features/auth/data/sign_in.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The six digits from the mail. The last one signs in, there is no button to press.
class CodeScreen extends ConsumerStatefulWidget {
  const CodeScreen({super.key});

  static const path = '${Links.signIn}/code';

  @override
  ConsumerState<CodeScreen> createState() => _CodeScreenState();
}

class _CodeScreenState extends ConsumerState<CodeScreen> {
  final _code = TextEditingController();

  /// Stays on the page while the next one opens.
  late SentCode _sent = ref.read(sentCodeProvider)!;
  bool _busy = false;
  String? _error;

  /// Nothing wrong with the code, so the digits stay for another try.
  ApiError? _problem;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _enter(String code) async {
    setState(() {
      _busy = true;
      _error = _problem = null;
    });
    try {
      // Afterwards the gate leads on.
      await ref.read(sentCodeProvider.notifier).enter(code);
    } on ApiError catch (e) {
      if (!mounted) return;
      final l10n = context.l10n;
      final left = e.details['triesLeft'];
      setState(() {
        _busy = false;
        switch (e.code) {
          case ApiErrorCode.codeInvalid when left is! int || left > 0:
            _error = left is int ? l10n.authCodeWrong(n: left) : e.text(l10n);
          case ApiErrorCode.codeInvalid || ApiErrorCode.codeExpired:
            _error = l10n.authCodeDead;
          default:
            _problem = e;
        }
      });
      if (_error != null) _code.clear();
    }
  }

  Future<void> _sendAgain() async {
    setState(() {
      _busy = true;
      _error = _problem = null;
    });
    try {
      await ref.read(sentCodeProvider.notifier).sendCode(_sent.email);
      if (!mounted) return;
      _code.clear();
      showFbToast(context, context.l10n.authResent, icon: FbIcons.check);
    } on ApiError catch (e) {
      if (mounted) setState(() => _problem = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final sent = _sent = ref.watch(sentCodeProvider) ?? _sent;
    final problem = _problem;
    final canRetry = problem != null && _code.text.length == 6;
    return PopScope(
      // Going back means another address.
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) ref.read(sentCodeProvider.notifier).forget();
      },
      child: FbPage(
        title: l10n.authCodeTitle,
        subtitle: l10n.authCodeBody(email: '\u2066${sent.email}\u2069'),
        bottom: canRetry
            ? FbButton(
                l10n.coreRetry,
                busy: _busy,
                onPressed: () => _enter(_code.text),
              )
            : null,
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
              child: FbCodeField(
                controller: _code,
                error: _error,
                enabled: !_busy,
                onCompleted: _enter,
              ),
            ),
            if (problem != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, FbSpace.item, 20, 0),
                child: FbBanner(
                  tone: FbTone.warn,
                  icon: problem.isOffline
                      ? FbIcons.wifiSlash
                      : FbIcons.warningCircle,
                  title: problem.text(l10n),
                ),
              ),
            const SizedBox(height: FbSpace.x6),
            _busy && !canRetry
                ? const SizedBox(height: 56, child: Center(child: FbSpinner()))
                : FbLiveBuilder(
                    every: const Duration(seconds: 1),
                    builder: (context) => _waiting(context, sent),
                  ),
          ],
        ),
      ),
    );
  }

  /// No code yet: first patience, then what helps.
  Widget _waiting(BuildContext context, SentCode sent) {
    final l10n = context.l10n;
    final c = context.colors;
    final wait = sent.wait;
    final isSoon = wait > Duration.zero;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: FbSpace.page.copyWith(bottom: 6),
          child: Text(
            isSoon ? l10n.authCodeSoon : l10n.authCodeLate,
            style: context.type.caption.tinted(c.inkSoft),
          ),
        ),
        FbRow(
          icon: FbIcons.arrowClockwise,
          title: l10n.authResend,
          titleColor: isSoon ? c.inkSoft : null,
          value: isSoon ? context.format.countdown(wait) : null,
          chevron: false,
          onTap: isSoon || _busy ? null : _sendAgain,
        ),
        const FbHairline(indent: 60),
        FbRow(
          icon: FbIcons.pencilSimple,
          title: l10n.authOtherEmail,
          chevron: false,
          onTap: () => fbGoBack(context),
        ),
      ],
    );
  }
}
