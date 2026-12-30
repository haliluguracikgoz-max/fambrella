import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The page of one person: how it goes, and what one can do.
class MemberScreen extends ConsumerWidget {
  const MemberScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final canOpenSettings = ref.watch(
      familyNowProvider.select((family) {
        final member = family?.member(id);
        return member != null && family!.canEdit(member, Editable.profile);
      }),
    );
    return FbPage(
      onRefresh: ref.read(familyProvider.notifier).refresh,
      actions: [
        if (canOpenSettings)
          FbIconButton(
            FbIcons.gearSix,
            label: l10n.familySettings,
            onPressed: () => context.push(Links.memberSettings(id)),
          ),
      ],
      body: FbData(
        value: ref.watch(familyProvider),
        onRetry: ref.read(familyProvider.notifier).refresh,
        builder: (context, family) {
          final member = family.member(id);
          if (member == null) return const FbGone();
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              MemberHeader(member, isMe: family.isMe(member)),
              const SizedBox(height: FbSpace.x6),
              PersonQuickActions(family: family, member: member),
              const SizedBox(height: FbSpace.x6),
              PersonActionRows(family: family, member: member),
            ],
          );
        },
      ),
    );
  }
}

/// The large avatar with the name and one line about where somebody is.
class MemberHeader extends ConsumerWidget {
  const MemberHeader(this.member, {this.isMe = false, super.key});

  final Member member;
  final bool isMe;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final words = ref.watch(wordsProvider);
    return Padding(
      padding: FbSpace.page,
      child: Column(
        children: [
          MemberAvatar(member, size: 96),
          const SizedBox(height: FbSpace.item),
          FbLiveBuilder(
            builder: (context) {
              final now = words(member, context.format);
              return Column(
                children: [
                  Semantics(
                    header: true,
                    child: Text(
                      now.title,
                      textAlign: TextAlign.center,
                      style: context.type.title,
                    ),
                  ),
                  PersonLine(now, textAlign: TextAlign.center),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}
