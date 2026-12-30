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
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(context.push(CodeScreen.path));
      });
    }
  }

  @override
  void dispose() {
    _typing?.cancel();
    _email.dispose();
    super.dispose();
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
    _email.text = address;
    setState(() => _better = _error = _problem = null);
  }

  Future<void> _submit() async {
    _typing?.cancel();
    var address = _email.text.trim();
    final better = betterAddress(address);
    if (!isAddress(address)) {
      setState(() {
        _error = context.l10n.authEmailInvalid;
        _better = better;
      });
      return;
    }
    if (better != null) {
      final chosen = await _askWhich(address, better);
      if (chosen == null || !mounted) return;
      _use(address = chosen);
    }
    setState(() {
      _busy = true;
      _problem = null;
    });
    try {
      await ref.read(sentCodeProvider.notifier).sendCode(address);
      if (mounted) unawaited(context.push(CodeScreen.path));
    } on ApiError catch (e) {
      if (mounted) setState(() => _problem = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Nobody waits for a code that went to a wrong address. The typed one stays a choice,
  /// because it may be right after all.
  Future<String?> _askWhich(String typed, String better) => showFbSheet<String>(
    context,
    builder: (context) {
      final l10n = context.l10n;
      Widget choice(String address, String note) => FbRow(
        title: '\u2066$address\u2069',
        subtitle: note,
        strong: true,
        onTap: () => Navigator.of(context).pop(address),
      );
      return FbSheet(
        title: l10n.authWhichTitle,
        children: [
          choice(better, l10n.authWhichBetter),
          const FbHairline(indent: FbSpace.margin),
          choice(typed, l10n.authWhichTyped),
        ],
      );
    },
  );

  Future<void> _leavePhone() async {
    final l10n = context.l10n;
    final yes = await confirmFb(
      context,
      title: l10n.authLeaveTitle,
      message: l10n.authLeaveBody,
      action: l10n.coreSignOut,
      destructive: true,
    );
    if (yes) await ref.read(sessionProvider.notifier).signOut();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final isAgain = _known(ref.watch) != null;
    final body = _content(context, isAgain: isAgain);
    final bottom = FbButton(l10n.authSendCode, busy: _busy, onPressed: _submit);
    if (!isAgain) {
      return FbPage(
        title: l10n.authEmailTitle,
        subtitle: l10n.authEmailBody,
        bottom: bottom,
        body: body,
      );
    }
    return FbPage.root(
      title: l10n.authAgainTitle,
      subtitle: _isProtected ? l10n.authAgainProtected : l10n.authAgainBody,
      actions: [
        FbSosTab(
          isCurrent: false,
          onTap: () => context.go(Links.emergency),
          onHeld: () => unawaited(startSos(context, ref)),
        ),
      ],
      bottom: bottom,
      body: body,
    );
  }

  /// Whether link, siren, SOS and reminders really go on. Nothing is claimed that the
  /// phone does not say.
  bool get _isProtected {
    final link = ref.watch(linkStateProvider).valueOrNull;
    if (link == null) return false;
    return link.connected ||
        !const {
          null,
          LinkReason.signedOut,
          LinkReason.refused,
          LinkReason.paused,
        }.contains(link.reason);
  }

  Widget _content(BuildContext context, {required bool isAgain}) {
    final l10n = context.l10n;
    final better = _better;
    final problem = _problem;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AutofillGroup(
            child: FbTextField(
              controller: _email,
              spokenLabel: l10n.authEmailTitle,
              hint: l10n.authEmailHint,
              error: _error,
              autofocus: !isAgain,
              enabled: !_busy,
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.send,
              textCapitalization: TextCapitalization.none,
              textDirection: TextDirection.ltr,
              autofillHints: const [AutofillHints.email],
              inputFormatters: [
                FilteringTextInputFormatter.deny(RegExp(r'\s')),
              ],
              onChanged: _onTyped,
              onSubmitted: (_) => _submit(),
            ),
          ),
          if (better != null) ...[
            const SizedBox(height: FbSpace.item),
            _Suggestion(address: better, onTap: () => _use(better)),
          ],
          if (problem != null) ...[
            const SizedBox(height: FbSpace.item),
            FbBanner(
              tone: FbTone.warn,
              icon: problem.isOffline
                  ? FbIcons.wifiSlash
                  : FbIcons.warningCircle,
              title: problem.text(l10n),
            ),
          ],
          if (isAgain) ...[
            const SizedBox(height: FbSpace.item),
            Transform.translate(
              offset: Offset(
                Directionality.of(context) == TextDirection.ltr ? -14 : 14,
                0,
              ),
              child: FbButton.quiet(
                l10n.authLeave,
                dense: true,
                onPressed: _busy ? null : _leavePhone,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// "Bunu mu demek istedin?" with the address that was probably meant.
class _Suggestion extends StatelessWidget {
  const _Suggestion({required this.address, required this.onTap});

  final String address;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    return Semantics(
      container: true,
      liveRegion: true,
      button: true,
      child: FbTap(
        onTap: onTap,
        borderRadius: FbRadius.fieldAll,
        color: c.rainSoft,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      context.l10n.authWhichBetter,
                      style: t.caption.tinted(c.ink),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      address,
                      textDirection: TextDirection.ltr,
                      style: t.label.tinted(c.rain),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Icon(FbIcons.check, size: 20, color: c.rain),
            ],
          ),
        ),
      ),
    );
  }
}
