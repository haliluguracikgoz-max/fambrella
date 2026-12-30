import 'dart:async';

import 'package:fambrella/features/family/ui/family_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Acil durum kişileri": people outside the family who get a text message when an SOS
/// stays without an answer, and who can be called from the health card.
class ContactsPage extends ConsumerWidget {
  const ContactsPage(this.memberId, {super.key});

  final String memberId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final provider = emergencyContactsProvider(memberId);
    final member = ref.watch(memberProvider(memberId));
    final answer = ref.watch(provider);
    final contacts = answer.hasError ? null : answer.valueOrNull?.value;
    final add = FbButton(
      l10n.familyContactAdd,
      onPressed: () => unawaited(showEmergencyContactSheet(context, memberId)),
    );
    return FbPage(
      title: l10n.familyEmergency(whose: 'theirs'),
      subtitle: l10n.familyContactsMean,
      titleEnd: switch (member) {
        null => null,
        Member(isActive: true) => MemberAvatar(
          member,
          size: FbHead.endSize,
          showState: false,
        ),
        _ => FreePlace(member.name, size: FbHead.endSize),
      },
      onRefresh: ref.read(provider.notifier).refresh,
      bottom: contacts == null ? null : add,
      slivers: contacts == null || contacts.isEmpty
          ? [
              SliverFillRemaining(
                hasScrollBody: false,
                child: FbData(
                  value: answer,
                  onRetry: ref.read(provider.notifier).refresh,
                  builder: (_, _) => FbEmpty(
                    picture: 'sos',
                    title: l10n.familyContactsNobody,
                  ),
                ),
              ),
            ]
          : [
              SliverReorderableList(
                itemCount: contacts.length,
                onReorder: (from, to) =>
                    unawaited(_move(context, ref, contacts, from, to)),
                proxyDecorator: (row, _, _) => Material(
                  color: context.colors.card,
                  elevation: 3,
                  child: row,
                ),
                itemBuilder: (context, index) => _ContactRow(
                  key: ValueKey(contacts[index].id),
                  index: index,
                  contact: contacts[index],
                  onTap: () => unawaited(
                    showEmergencyContactSheet(
                      context,
                      memberId,
                      contact: contacts[index],
                    ),
                  ),
                ),
              ),
              SliverToBoxAdapter(child: _SmsMissing(memberId)),
            ],
    );
  }

  Future<void> _move(
    BuildContext context,
    WidgetRef ref,
    List<EmergencyContact> contacts,
    int from,
    int to,
  ) async {
    final next = [...contacts];
    final moved = next.removeAt(from);
    // Counted with the row that is moving still in its place.
    next.insert(to > from ? to - 1 : to, moved);
    final path =
        '${ref.read(familyPathProvider)}/members/$memberId/emergency-contacts';
    final api = ref.read(apiProvider);
    await sendOrSay(
      context,
      () => ref
          .read(emergencyContactsProvider(memberId).notifier)
          .change(
            (_) => next,
            () => api.put(
              path,
              listToJson(next.map((contact) => contact.toJson())),
            ),
          ),
    );
  }
}

class _ContactRow extends StatelessWidget {
  const _ContactRow({
    required this.index,
    required this.contact,
    required this.onTap,
    super.key,
  });

  final int index;
  final EmergencyContact contact;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => ReorderableDelayedDragStartListener(
    index: index,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (index > 0) const FbHairline(indent: 76),
        FbRow(
          leading: FbAvatar(name: contact.name, colorIndex: null),
          title: contact.name,
          subtitle: [
            if (contact.relation case final relation? when relation.isNotEmpty)
              relation,
            context.format.isolate('${PhoneNumber.parse(contact.phone)}'),
          ].join(' · '),
          onTap: onTap,
        ),
      ],
    ),
  );
}

/// Without internet the phone itself writes to them, when it may.
class _SmsMissing extends ConsumerWidget {
  const _SmsMissing(this.memberId);

  final String memberId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isMissing =
        FbBuild.sendSms &&
        ref.watch(meProvider)?.id == memberId &&
        ref.watch(protectionProvider).valueOrNull?[Guard.sms] ==
            GuardState.missing;
    if (!isMissing) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: FbSpace.x6),
      child: FbRow(
        icon: FbIcons.chatText,
        title: context.l10n.familySmsMissing,
        subtitle: context.l10n.familySmsMissingMeans,
        arrow: true,
        onTap: () => unawaited(context.push<bool>(Links.smsDisclosure)),
      ),
    );
  }
}
