import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/links.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

/// Switches sharing with somebody on again, the way it was before. When this phone does
/// not know how it was, the person says so on the page of [share].
Future<void> shareAgain(
  BuildContext context,
  WidgetRef ref,
  MemberShare share,
) async {
  final sharing = ref.read(shareSwitchProvider);
  final back = sharing.backFor(share);
  if (back == null) {
    await context.push<void>(
      Links.sharingWith(share.memberId, mode: ShareMode.precise),
    );
    return;
  }
  try {
    await sharing.set(back, memberId: share.memberId);
  } on ApiError catch (e) {
    if (context.mounted) showFbToast(context, e.text(context.l10n));
  }
}
