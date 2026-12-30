import 'dart:async';

import 'package:fambrella/features/settings/ui/answer_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What the family knows about me, and the way out of this phone.
class MePage extends ConsumerStatefulWidget {
  const MePage({super.key});

  @override
  ConsumerState<MePage> createState() => _MePageState();
}

class _MePageState extends ConsumerState<MePage> {
  bool _isLeaving = false;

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
    return FbPage(
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _Head(user),
          FbGroup(
            children: [
              FbRow(
                icon: FbIcons.signOut,
                title: l10n.coreSignOut,
                trailing: _isLeaving ? const FbSpinner() : null,
                onTap: _isLeaving ? null : _signOut,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Name and face. The name is what the family sees.
class _Head extends ConsumerWidget {
  const _Head(this.user);

  final User user;

  static const _face = 60.0;

  Future<void> _changeName(BuildContext context, WidgetRef ref) =>
      showFbSheet<void>(
        context,
        builder: (context) => AnswerSheet(
          title: context.l10n.settingsNameTitle,
          answer: user.displayName ?? '',
          maxLength: 40,
          autofillHints: const [AutofillHints.givenName],
          onSave: (name) => ref.read(sessionProvider.notifier).updateMe({
            'displayName': name,
          }),
        ),
      );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final t = context.type;
    final name = user.displayName ?? context.l10n.settingsNameAdd;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
      child: Row(
        spacing: FbSpace.item,
        children: [
          Expanded(
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: Semantics(
                button: true,
                hint: context.l10n.settingsNameChange,
                child: FbTap(
                  onTap: () => unawaited(_changeName(context, ref)),
                  borderRadius: FbRadius.fieldAll,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text.rich(
                        TextSpan(
                          // The pencil never stands alone on a line.
                          text: '$name\u00a0',
                          children: [
                            WidgetSpan(
                              alignment: PlaceholderAlignment.middle,
                              child: Padding(
                                padding: const EdgeInsetsDirectional.only(
                                  start: 2,
                                ),
                                child: Icon(
                                  FbIcons.pencilSimple,
                                  size: 20,
                                  color: c.inkSoft,
                                ),
                              ),
                            ),
                          ],
                        ),
                        style: t.title,
                      ),
                      Text(
                        context.format.isolate(user.email),
                        style: t.body.tinted(c.inkSoft),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          FbAvatar(
            name: name,
            colorIndex: ref.watch(meProvider)?.colorIndex ?? 0,
            photoUrl: user.photoUrl,
            size: _face,
          ),
        ],
      ),
    );
  }
}
