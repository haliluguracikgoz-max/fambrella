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

/// Why the last code did not open the app.
sealed class _Refusal {
  const _Refusal();
}

class _Wrong extends _Refusal {
  const _Wrong(this.triesLeft);

  final int? triesLeft;
}

/// Too old, or tried too often. Nobody can tell which, and only a new one helps.
class _Dead extends _Refusal {
  const _Dead();
}

class _CodeScreenState extends ConsumerState<CodeScreen> {
  final _code = TextEditingController();

  /// Stays on the page while the next one opens.
  late SentCode _sent = ref.read(sentCodeProvider)!;
  bool _busy = false;
  bool _wasSentAgain = false;
  _Refusal? _refusal;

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
      _refusal = null;
      _problem = null;
    });
    try {
      // Afterwards the gate leads on.
      await ref.read(sentCodeProvider.notifier).enter(code);
    } on ApiError catch (e) {
      if (!mounted) return;
      final left = e.details['triesLeft'];
      setState(() {
        _busy = false;
        switch (e.code) {
          case ApiErrorCode.codeInvalid when left != 0:
            _refusal = _Wrong(left is int ? left : null);
          case ApiErrorCode.codeInvalid || ApiErrorCode.codeExpired:
            _refusal = const _Dead();
          default:
            _problem = e;
        }
      });
      if (_refusal != null) _code.clear();
    }
  }

  Future<void> _sendAgain() async {
    setState(() {
      _busy = true;
      _refusal = null;
      _problem = null;
    });
    try {
      await ref.read(sentCodeProvider.notifier).sendCode(_sent.email);
      if (!mounted) return;
      _code.clear();
      _wasSentAgain = true;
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
    final newcomersFrom = sent.newcomersFrom;
    return PopScope(
      // Going back means another address.
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) ref.read(sentCodeProvider.notifier).forget();
      },
      child: FbPage(
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FbStepTitle(
              newcomersFrom == null
                  ? l10n.authCodeTitle
                  : l10n.authCodeKnownTitle,
              below: LinkedText(
                l10n.authCodeTo(email: context.format.address(sent.email)),
                style: context.type.body.tinted(context.colors.inkSoft),
                links: {'change': () => fbGoBack(context)},
              ),
            ),
            const SizedBox(height: 28),
            Padding(
              padding: FbSpace.page,
              child: FbCodeField(
                controller: _code,
                isWrong: _refusal != null,
                enabled: !_busy,
                onChanged: (text) {
                  if (_refusal != null && text.isNotEmpty) {
                    setState(() => _refusal = null);
                  }
                },
                onCompleted: _enter,
              ),
            ),
            const SizedBox(height: 8),
            FbReveal(
              news: _busy ? _busy : _refusal ?? _problem,
              child: Padding(
                padding: FbSpace.page,
                child: _busy
                    ? const Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: SizedBox.square(
                          dimension: FbSize.touch,
                          child: Align(
                            alignment: AlignmentDirectional.centerStart,
                            child: FbSpinner(),
                          ),
                        ),
                      )
                    : FbLiveBuilder(
                        every: const Duration(seconds: 1),
                        builder: (context) => _line(context, sent),
                      ),
              ),
            ),
            // Below the boxes: with large words they would be behind the keyboard.
            if (newcomersFrom != null) ...[
              const SizedBox(height: FbSpace.x4),
              Padding(
                padding: FbSpace.page,
                child: Text(
                  l10n.authCodeNewcomers(
                    time: context.format.moment(newcomersFrom),
                  ),
                  style: context.type.body.tinted(context.colors.ink),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  static String _sentence(String text) =>
      RegExp(r'[.!?…؟]$').hasMatch(text) ? text : '$text.';

  /// The words for a server that is slow or in trouble end with "try again", and so does
  /// the line.
  static String _whatHappened(ApiError problem, L10n l10n) =>
      switch (problem.code) {
        ApiErrorCode.timeout ||
        ApiErrorCode.internal ||
        ApiErrorCode.mailUnavailable => l10n.coreErrorTitle,
        _ => problem.text(l10n),
      };

  /// Below the boxes stands one thing at a time: what went wrong, then patience, then
  /// what helps.
  Widget _line(BuildContext context, SentCode sent) {
    final l10n = context.l10n;
    final bad = context.colors.sosText;
    if (_problem case final problem?) {
      final canTryAgain = _code.text.length == 6;
      return LinkedLine(
        l10n.authCodeProblem(problem: _sentence(_whatHappened(problem, l10n))),
        links: {'retry': canTryAgain ? () => _enter(_code.text) : _sendAgain},
      );
    }
    switch (_refusal) {
      case _Wrong(:final triesLeft?):
        return LinkedLine(l10n.authCodeWrong(n: triesLeft), color: bad);
      case _Wrong():
        return LinkedLine(l10n.authCodeWrongOnly, color: bad);
      case _Dead():
        return LinkedLine(
          l10n.authCodeDead,
          links: {'again': _sendAgain},
          color: bad,
        );
      case null:
        break;
    }
    final wait = sent.wait;
    if (wait <= Duration.zero) {
      return LinkedLine(l10n.authCodeLate, links: {'again': _sendAgain});
    }
    final isJustSent = wait > SentCode.pause - const Duration(seconds: 4);
    return LinkedLine(
      _wasSentAgain && isJustSent
          ? l10n.authResent
          : l10n.authCodeNext(time: context.format.countdown(wait)),
    );
  }
}
