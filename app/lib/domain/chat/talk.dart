import 'package:collection/collection.dart';
import 'package:fambrella/domain/chat/chat_providers.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Somebody whose words are in a conversation.
typedef Author = ({String name, int colorIndex, String? photoUrl});

/// A conversation together with its people, as the screens need it. It also exists for
/// two people who have never written to each other.
@immutable
class Talk {
  const Talk({
    required this.conversation,
    required this.title,
    required this.others,
    required this.authors,
    required this.isWritable,
    this.other,
    this.notice,
  });

  final Conversation conversation;

  /// The name of the family, or of the other person.
  final String title;

  /// Everybody else who reads what is written here.
  final List<Member> others;

  /// Everybody who may have written something here, by the id of the member.
  final Map<String, Author> authors;

  /// The other one in a private conversation, also after they have left.
  final Author? other;
  final bool isWritable;

  /// Why this person cannot write to anybody at the moment.
  final String? notice;

  String get id => conversation.id;
  bool get isFamily => conversation.isFamily;

  /// The other person in a private conversation, or null after they have left.
  Member? get partner => isFamily ? null : others.firstOrNull;
}

Talk _talk(FamilyState family, Conversation conversation, String? notice) {
  final others = [
    for (final member in family.others)
      if (conversation.isFamily || conversation.memberIds.contains(member.id))
        member,
  ];
  final authors = <String, Author>{
    for (final person in conversation.former)
      person.id: (
        name: person.name,
        colorIndex: person.colorIndex,
        photoUrl: null,
      ),
    for (final member in family.active)
      member.id: (
        name: member.name,
        colorIndex: member.colorIndex,
        photoUrl: member.photoUrl,
      ),
  };
  final other = conversation.isFamily
      ? null
      : authors[conversation.memberIds.firstWhereOrNull(
          (id) => id != family.myId,
        )];
  return Talk(
    conversation: conversation,
    title: conversation.isFamily ? family.name : other?.name ?? '',
    others: others,
    authors: authors,
    other: other,
    notice: notice,
    isWritable:
        notice == null &&
        conversation.writable &&
        (conversation.isFamily || others.isNotEmpty),
  );
}

/// Every conversation there is, and one with everybody one could write to: the family
/// first, then the private ones with the newest message on top, then the people in the
/// order of the family. Null while nothing is known yet.
final talksProvider = Provider.autoDispose<List<Talk>?>((ref) {
  final family = ref.watch(familyNowProvider);
  if (family == null) return null;
  final known = ref.watch(conversationsProvider).valueOrNull?.value ?? const [];
  final begun = {for (final one in known) one.id};
  // It is about the account, so it also counts where nothing was written yet.
  final notice = known.map((one) => one.notice).nonNulls.firstOrNull;
  return [
    for (final one in [
      if (!begun.contains(family.id))
        Conversation(id: family.id, isFamily: true),
      ...known,
      for (final member in family.others)
        if (directId(family.myId, member.id) case final id
            when !begun.contains(id))
          Conversation(
            id: id,
            isFamily: false,
            memberIds: [family.myId, member.id],
          ),
    ])
      _talk(family, one, notice),
  ];
});

/// One of them, or null when there is none with this id.
final talkProvider = Provider.autoDispose.family<Talk?, String>(
  (ref, id) =>
      ref.watch(talksProvider)?.firstWhereOrNull((talk) => talk.id == id),
);
