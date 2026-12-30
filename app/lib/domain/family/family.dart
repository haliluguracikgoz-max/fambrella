import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/domain/family/member.dart';
import 'package:fambrella/domain/family/visibility.dart' as rights;
import 'package:fambrella/domain/family/visibility.dart' show Editable, Private;
import 'package:fambrella/domain/session/session.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

export 'package:fambrella/domain/family/member.dart';

/// The family on screen with everybody in it, as in `docs/api/core.md`.
@immutable
class FamilyState {
  const FamilyState({
    required this.id,
    required this.name,
    required this.myId,
    required this.members,
  });

  factory FamilyState.fromJson(Json json) {
    final family = json.object('family', (family) => family);
    return FamilyState(
      id: family.str('id'),
      name: family.str('name'),
      myId: json.str('me'),
      members: json.list('members', Member.fromJson),
    );
  }

  final String id;
  final String name;

  /// The member who uses this phone.
  final String myId;

  /// Everybody, also people who are only invited so far.
  final List<Member> members;

  Member get me => members.firstWhere((m) => m.id == myId);
  Member? member(String id) => members.firstWhereOrNull((m) => m.id == id);
  bool isMe(Member member) => member.id == myId;

  List<Member> get active => [
    for (final member in members)
      if (member.isActive) member,
  ];

  /// For whom a place is kept, but who has not come yet.
  List<Member> get invited => [
    for (final member in members)
      if (!member.isActive) member,
  ];

  /// Everybody who has joined, without the person who uses this phone.
  List<Member> get others => [
    for (final member in active)
      if (member.id != myId) member,
  ];

  /// Everybody in the order of the family, with the person who uses this phone at the
  /// end.
  List<Member> get meLast => [...members.where((m) => !isMe(m)), me];

  /// Who is at a place right now, in the order of [meLast]. Without anybody whose phone
  /// has been silent for half an hour: of them it is not known any more.
  List<Member> peopleAt(String placeId) => [
    for (final member in meLast)
      if (member.isActive &&
          member.presence?.place?.id == placeId &&
          (isMe(member) || member.isHeardOf))
        member,
  ];

  /// Whom [member] trusts, in their order: the chosen ones, otherwise the owner, for the
  /// owner the first adult. Also when the app of that one is off. They see the medicines
  /// and hear about health.
  List<Member> closeContactsOf(Member member) =>
      _inOrder(member.closeContactIds);

  /// Who hears first of an alarm, an empty battery or a phone that cannot be reached: the
  /// same people. Only when nobody was chosen and the app of that one is off, somebody
  /// else stands in, who learns nothing about health.
  List<Member> alarmContactsOf(Member member) =>
      _inOrder(member.alarmContactIds);

  List<Member> _inOrder(List<String> ids) => [
    for (final id in ids) ...active.where((member) => member.id == id),
  ];

  // Who may do what, see `visibility.dart`. The server decides; this only keeps away
  // what it would refuse.

  /// Invite, remove, change roles.
  bool get canManage => me.role.managesFamily;
  bool get canEditPlaces => me.role.isAdult;

  /// Whether this phone may show [what] of [member].
  bool canSee(Member member, Private what) => rights.canSee(me, member, what);

  /// Whether the person who uses this phone may change [what] of [member].
  bool canEdit(Member member, Editable what) =>
      rights.canEdit(me, member, what);

  /// What the person who uses this phone may make of [member].
  Set<Role> rolesFor(Member member) => rights.rolesFor(me, member);

  /// Everybody may ring everybody, only children not each other. Whether the phone rings
  /// is up to its owner: the answer to the siren says `not_allowed`.
  bool canRingSiren(Member member) =>
      !isMe(member) &&
      member.isActive &&
      (me.role != Role.child || member.role != Role.child);

  FamilyState withPresence(String memberId, Presence presence) => FamilyState(
    id: id,
    name: name,
    myId: myId,
    members: [
      for (final member in members)
        member.id == memberId ? member.withPresence(presence) : member,
    ],
  );
}

/// The id of the family on screen, or null before the person has one. Somebody can
/// belong to several.
final activeFamilyProvider = NotifierProvider<ActiveFamily, String?>(
  ActiveFamily.new,
);

class ActiveFamily extends Notifier<String?> {
  static const _key = 'user.family';

  @override
  String? build() {
    final memberships = ref.watch(
      sessionProvider.select((s) => s is SignedIn ? s.memberships : null),
    );
    final ids = [for (final m in memberships ?? <Membership>[]) m.familyId];
    final chosen = ref.watch(settingsStoreProvider)[_key];
    return ids.contains(chosen) ? chosen : ids.firstOrNull;
  }

  /// The same id read once more is no other family.
  @override
  bool updateShouldNotify(String? previous, String? next) => previous != next;

  void choose(String familyId) {
    state = familyId;
    unawaited(ref.read(settingsStoreProvider).set(_key, familyId));
  }
}

/// For screens that only exist inside a family.
final familyIdProvider = Provider<String>(
  (ref) =>
      ref.watch(activeFamilyProvider) ??
      (throw StateError('There is no family yet')),
);

/// The beginning of nearly every address: `/families/<id>`.
final familyPathProvider = Provider<String>(
  (ref) => '/families/${ref.watch(familyIdProvider)}',
);

/// The family with all members and how their phones are doing.
final familyProvider = cachedRead<FamilyState>(
  request: (ref) => ReadRequest(ref.watch(familyPathProvider)),
  decode: (json) => FamilyState.fromJson(json! as Json),
  refreshOn: const {
    'family.changed',
    'member.changed',
    'plan.changed',
    'presence.changed',
    'sos.changed',
  },
  patch: (family, event) {
    if (event.type != 'presence.changed') return null;
    final memberId = event.data.strOrNull('memberId');
    final presence = event.data.objectOrNull('presence', Presence.fromJson);
    if (memberId == null || presence == null) return null;
    if (family.member(memberId) == null) return null;
    return family.withPresence(memberId, presence);
  },
);

/// The family without its loading states, for small parts of a screen.
final familyNowProvider = Provider.autoDispose<FamilyState?>((ref) {
  final family = ref.watch(familyProvider);
  return family.hasError ? null : family.valueOrNull?.value;
});

/// One person, or null when that person is not in the family (any more).
final memberProvider = Provider.autoDispose.family<Member?, String>(
  (ref, id) => ref.watch(familyNowProvider)?.member(id),
);

/// The member who uses this phone.
final meProvider = Provider.autoDispose<Member?>(
  (ref) => ref.watch(familyNowProvider)?.me,
);

/// Whether this phone shows the big-button interface. Known from the first frame on.
final simpleModeProvider = Provider<bool>((ref) {
  const key = 'user.simple';
  final settings = ref.watch(settingsStoreProvider);
  ref.watch(accountKeyProvider);
  final now = ref.watch(meProvider.select((me) => me?.simpleMode));
  final before = settings[key] == 'on';
  if (now == null) return before;
  if (now != before) unawaited(settings.set(key, now ? 'on' : null));
  return now;
});
