import 'dart:async';

import 'package:fambrella/features/settings/ui/answer_sheet.dart';
import 'package:fambrella/features/settings/ui/page_head.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What the family sees of me, and the way out of this phone.
class MePage extends ConsumerStatefulWidget {
  const MePage({super.key});

  @override
  ConsumerState<MePage> createState() => _MePageState();
}

class _MePageState extends ConsumerState<MePage> {
  bool _isLeaving = false;

  Future<void> _changeName(User user) => showFbSheet<void>(
    context,
    builder: (context) => AnswerSheet(
      title: context.l10n.settingsNameTitle,
      answer: user.displayName ?? '',
      maxLength: 40,
      autofillHints: const [AutofillHints.givenName],
      onSave: (name) =>
          ref.read(sessionProvider.notifier).updateMe({'displayName': name}),
    ),
  );

  Future<void> _signOut() async {
    final l10n = context.l10n;
    final session = ref.read(sessionProvider.notifier);
    final unsent = ref.read(outboxProvider).items.length;
    final sure = await confirmFb(
      context,
      title: l10n.settingsSignOutTitle,
      message: [
        l10n.settingsSignOutBody,
        if (unsent > 0) l10n.settingsSignOutUnsent(n: unsent),
      ].join('\n'),
      action: l10n.coreSignOut,
    );
    if (!sure || !mounted) return;
    // Without internet this takes a few seconds. The page goes when it is done.
    setState(() => _isLeaving = true);
    await session.signOut();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final user = ref.watch(userProvider);
    if (user == null) return const FbPage(body: SizedBox.shrink());
    final name = user.displayName ?? l10n.settingsNameAdd;
    return FbPage(
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PageHead(
            title: TextSpan(
              // The pencil never stands alone on a line.
              text: '$name\u00a0',
              children: [
                WidgetSpan(
                  alignment: PlaceholderAlignment.middle,
                  child: Padding(
                    padding: const EdgeInsetsDirectional.only(start: 2),
                    child: Icon(
                      FbIcons.pencilSimple,
                      size: 20,
                      color: context.colors.inkSoft,
                    ),
                  ),
                ),
              ],
            ),
            subtitle: context.format.isolate(user.email),
            onTap: () => unawaited(_changeName(user)),
            tapHint: l10n.settingsNameChange,
            end: FbAvatar(
              name: name,
              colorIndex: ref.watch(meProvider)?.colorIndex ?? 0,
              photoUrl: user.photoUrl,
              size: PageHead.endSize,
            ),
          ),
          FbRow(
            icon: FbIcons.signOut,
            title: l10n.settingsSignOut,
            trailing: _isLeaving ? const FbSpinner() : null,
            onTap: _isLeaving ? null : _signOut,
          ),
        ],
      ),
    );
  }
}
