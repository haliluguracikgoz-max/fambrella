import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Below the map: everybody, or the one person who is lit.
class HomeSheet extends ConsumerWidget {
  const HomeSheet({
    required this.controller,
    required this.sizes,
    required this.selectedId,
    required this.onSelected,
    super.key,
  });

  final DraggableScrollableController controller;
  final List<double> sizes;
  final String? selectedId;
  final ValueChanged<String?> onSelected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final family = ref.watch(familyProvider);
    return FbMapSheet(
      controller: controller,
      sizes: sizes,
      slivers: [
        SliverToBoxAdapter(
          child: FbData(
            value: family,
            onRetry: ref.read(familyProvider.notifier).refresh,
            skeleton: const FbSkeletonRows(count: 3),
            builder: (context, family) {
              final member = family.member(selectedId ?? '');
              return member == null
                  ? _Everybody(family: family, onSelected: onSelected)
                  : _Person(
                      family: family,
                      member: member,
                      onClose: () => onSelected(null),
                    );
            },
          ),
        ),
      ],
    );
  }
}

class _Everybody extends ConsumerWidget {
  const _Everybody({required this.family, required this.onSelected});

  final FamilyState family;
  final ValueChanged<String?> onSelected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    if (family.members.length == 1) {
      return FbEmpty(
        picture: 'invite',
        title: l10n.homeAlone,
        body: l10n.homeAloneBody,
        action: family.canManage
            ? FbButton(
                l10n.coreInvite,
                expand: false,
                onPressed: () => context.push(Links.inviteSomebody),
              )
            : null,
      );
    }
    return FbGroup.people(
      children: [
        for (final member in family.meLast)
          MemberRow(
            member,
            isMe: family.isMe(member),
            onTap: () => member.isActive
                ? onSelected(member.id)
                : context.push(Links.member(member.id)),
          ),
      ],
    );
  }
}

/// Where this person is, since when, and what one can do.
class _Person extends ConsumerWidget {
  const _Person({
    required this.family,
    required this.member,
    required this.onClose,
  });

  final FamilyState family;
  final Member member;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final words = ref.watch(wordsProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FbLiveBuilder(
          builder: (context) {
            final now = words(member, context.format);
            return Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: InkWell(
                    onTap: () => context.push(Links.member(member.id)),
                    child: Padding(
                      padding: const EdgeInsetsDirectional.only(
                        start: FbSpace.margin,
                        top: 8,
                        bottom: 4,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(now.title, style: context.type.title),
                          PersonLine(now),
                        ],
                      ),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsetsDirectional.only(end: 4),
                  child: FbIconButton(
                    FbIcons.x,
                    label: context.l10n.coreClose,
                    onPressed: onClose,
                  ),
                ),
              ],
            );
          },
        ),
        const SizedBox(height: FbSpace.x4),
        PersonQuickActions(family: family, member: member),
        const SizedBox(height: FbSpace.x6),
        PersonActionRows(family: family, member: member),
      ],
    );
  }
}
