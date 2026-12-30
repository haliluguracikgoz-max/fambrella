import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Signed in, but the families are not known yet: only for a moment, or longer without
/// internet.
class OpeningScreen extends ConsumerStatefulWidget {
  const OpeningScreen({super.key});

  @override
  ConsumerState<OpeningScreen> createState() => _OpeningScreenState();
}

class _OpeningScreenState extends ConsumerState<OpeningScreen> {
  Object? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    if (_error != null) setState(() => _error = null);
    try {
      await ref.read(sessionProvider.notifier).reload();
    } on ApiError catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.colors.ground,
    body: SafeArea(
      child: _error == null
          ? Semantics(
              label: context.l10n.coreLoading,
              child: const Center(child: FbPicture('mark', height: 112)),
            )
          : Column(
              children: [
                Expanded(
                  child: Center(
                    child: FbErrorState(error: _error!, onRetry: _load),
                  ),
                ),
                FbButton.quiet(
                  context.l10n.coreSignOut,
                  onPressed: () => ref.read(sessionProvider.notifier).signOut(),
                ),
                const SizedBox(height: FbSpace.x4),
              ],
            ),
    ),
  );
}
