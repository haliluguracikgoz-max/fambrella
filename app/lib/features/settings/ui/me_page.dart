import 'dart:async';

import 'package:fambrella/features/settings/ui/name_sheet.dart';
import 'package:fambrella/features/settings/ui/page_parts.dart';
import 'package:fambrella/features/settings/ui/phone_sheet.dart';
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
    // Somebody in the family may have entered it for me.
    final kept = user.phone ?? ref.watch(meProvider)?.phone;
    final phone = kept == null ? null : PhoneNumber.parse(kept);
    return FbPage(
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PageHead(
            title: TextSpan(
              text: user.displayName ?? l10n.settingsNameAdd,
              children: [
                fbIconSpan(
                  context,
                  FbIcons.pencilSimple,
                  color: context.colors.inkSoft,
                ),
              ],
            ),
            subtitle: context.format.address(user.email),
            onTap: () => unawaited(
              showFbSheet<void>(
                context,
                builder: (_) => NameSheet(user.displayName),
              ),
            ),
            tapHint: l10n.settingsNameChange,
            end: _Face(user),
          ),
          FbRow(
            icon: FbIcons.phone,
            title: phone == null ? l10n.settingsPhoneAdd : '$phone',
            subtitle: phone == null
                ? l10n.settingsPhoneAddDetail
                : l10n.settingsPhoneDetail,
            onTap: () => unawaited(
              showFbSheet<void>(context, builder: (_) => PhoneSheet(phone)),
            ),
          ),
          const SizedBox(height: FbSpace.x6),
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

/// My photo, with a small camera on its lower end.
class _Face extends ConsumerWidget {
  const _Face(this.user);

  final User user;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    void change() => unawaited(changeMyPhoto(context));
    return Semantics(
      button: true,
      label: context.l10n.corePhotoTitle,
      excludeSemantics: true,
      onTap: change,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: change,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            FbAvatar(
              name: user.displayName ?? user.email,
              colorIndex: ref.watch(meProvider)?.colorIndex ?? 0,
              photoUrl: user.photoUrl,
              size: PageHead.endSize,
            ),
            PositionedDirectional(
              end: -4,
              bottom: -2,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: c.card,
                  border: Border.all(
                    color: c.line,
                    strokeAlign: BorderSide.strokeAlignOutside,
                  ),
                ),
                child: SizedBox.square(
                  dimension: 24,
                  child: Icon(FbIcons.camera, size: 14, color: c.ink),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
