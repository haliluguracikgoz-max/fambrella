import 'package:fambrella/domain/domain.dart';
import 'package:flutter/foundation.dart';

/// Who hears when a dose of somebody is missed. The server decides the same way: the close
/// contacts, otherwise whoever looks after the medicines, otherwise everybody else, and
/// only those whose app is on. Whoever stands in for a close contact at an alarm is one of
/// the others here.
@immutable
class Hearers {
  factory Hearers(FamilyState family, Member member) {
    final others = [
      for (final other in family.active)
        if (other.id != member.id && !other.hearsNothing) other,
    ];
    final close = family.closeContactsOf(member);
    final off = [
      for (final other in close)
        if (other.hearsNothing) other,
    ];
    final areAllOff = off.length == close.length;
    return Hearers._(
      family,
      people: [
        for (final other in areAllOff ? others : close)
          if (!other.hearsNothing &&
              (!areAllOff || canEdit(other, member, Editable.meds)))
            other,
      ],
      missing: areAllOff ? off : const [],
      hasOthers: others.isNotEmpty,
    );
  }

  const Hearers._(
    this._family, {
    required this.people,
    required this.missing,
    required this.hasOthers,
  });

  final FamilyState _family;

  /// They read which medicine it was. When this is empty the others hear only that
  /// somebody does not answer.
  final List<Member> people;

  /// The close contacts when the app is off for all of them, so that others hear it in
  /// their place.
  final List<Member> missing;

  /// Whether there is anybody at all whose app is on.
  final bool hasOthers;

  /// Nobody is left who may know what it is about.
  bool get isLost => missing.isNotEmpty && people.isEmpty;

  /// Nobody is left at all. Somebody alone in the family knows that without us.
  bool get isNobody => isLost && !hasOthers;

  bool get _hasMe => people.any(_family.isMe);

  /// Picks the sentence.
  String get who => switch (people.length) {
    0 => hasOthers ? 'family' : 'nobody',
    1 => _hasMe ? 'you' : 'one',
    _ => _hasMe ? 'both' : 'many',
  };

  /// Those who read it, with [you] for the one who holds this phone, in front.
  List<String> names({required String you}) => [
    if (_hasMe) you,
    for (final person in people)
      if (!_family.isMe(person)) person.name,
  ];
}
