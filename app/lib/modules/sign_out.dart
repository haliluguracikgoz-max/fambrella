import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/links.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

/// The SOS that runs from this phone. No page may have asked for it before.
Future<SosProgress?> _ownSos(WidgetRef ref) async {
  try {
    return await ref
        .read(ownSosProvider.future)
        .timeout(const Duration(seconds: 1));
  } on Object {
    return null;
  }
}

/// Asks whether to sign out on this phone, and says what ends with it. True when the
/// person means it; `SessionController.signOut` then does it.
///
/// An SOS of their own goes on, because whoever holds the phone may not be the person who
/// called for help. A silent one is not mentioned, and nothing here looks different.
Future<bool> askToSignOut(BuildContext context, WidgetRef ref) async {
  final l10n = context.l10n;
  final waiting = ref.read(outboxProvider).items.length;
  final unsent = waiting == 0 ? null : l10n.settingsSignOutUnsent(n: waiting);
  final sos = await _ownSos(ref);
  if (!context.mounted || !context.isInFront) return false;
  if (sos == null ||
      sos.stage == SosStage.ended ||
      sos.kind == SosKind.silent) {
    return confirmFb(
      context,
      title: l10n.settingsSignOutTitle,
      message: [l10n.settingsSignOutBody, ?unsent].join('\n'),
      action: l10n.coreSignOut,
    );
  }
  final router = GoRouter.of(context);
  final leaves = await showFbSheet<bool>(
    context,
    builder: (context) => FbSheet(
      title: l10n.settingsSignOutSos,
      message: [l10n.settingsSignOutSosBody, ?unsent].join('\n'),
      actions: [
        FbButton(
          l10n.settingsSignOutSosPage,
          onPressed: () => Navigator.of(context).pop(false),
        ),
        FbButton.quiet(
          l10n.coreSignOut,
          expand: true,
          onPressed: () => Navigator.of(context).pop(true),
        ),
      ],
      children: const [],
    ),
  );
  // Closing the sheet leads nowhere.
  if (leaves == false) await router.push<void>(Links.sos(sos.id));
  return leaves ?? false;
}
