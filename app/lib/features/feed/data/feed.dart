import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// Something that happened in the family, as the server tells it.
@immutable
class FeedEntry {
  const FeedEntry({
    required this.id,
    required this.at,
    required this.type,
    this.actorId,
    this.subjectId,
    this.data = const {},
  });

  factory FeedEntry.fromJson(Json json) => FeedEntry(
    id: json.str('id'),
    at: json.time('at'),
    type: json.str('type'),
    actorId: json.strOrNull('actorId'),
    subjectId: json.strOrNull('subjectId'),
    data: json.object('data', (data) => data),
  );

  final String id;
  final DateTime at;

  /// `place.arrived`, `list.done`, …: the table in `docs/api/core.md`. A newer server may
  /// send some that this app does not know.
  final String type;

  /// Who did it.
  final String? actorId;

  /// Whom it is about.
  final String? subjectId;

  /// Names as they were at that moment.
  final Json data;

  /// Whose face belongs to it.
  String? get personId => subjectId ?? actorId;

  /// What it is about: the `place` of a `place.arrived`.
  String get kind => type.split('.').first;

  /// Which place, trip, dose, …: the `placeId` of a `place.arrived`.
  Object? get thingId => data['${kind}Id'];

  bool isOlderThan(FeedEntry other) => switch (at.compareTo(other.at)) {
    0 => id.compareTo(other.id) < 0,
    final order => order < 0,
  };
}

/// Somebody the entries mention who has left the family.
@immutable
class FormerMember {
  const FormerMember({
    required this.id,
    required this.name,
    required this.colorIndex,
  });

  factory FormerMember.fromJson(Json json) => FormerMember(
    id: json.str('id'),
    name: json.str('name'),
    colorIndex: json.integer('colorIndex'),
  );

  final String id;
  final String name;
  final int colorIndex;
}

/// One answer of the server.
@immutable
class FeedPage {
  const FeedPage(this.entries, {this.next, this.people = const []});

  factory FeedPage.fromJson(Json json) => FeedPage(
    json.list('items', FeedEntry.fromJson),
    next: json.strOrNull('nextBefore'),
    people: json.list('people', FormerMember.fromJson),
  );

  /// The newest first.
  final List<FeedEntry> entries;

  /// Where the older ones begin. Null: there are none.
  final String? next;
  final List<FormerMember> people;
}

/// Everything loaded so far, without a gap: the newest page and what somebody has
/// scrolled down to.
@immutable
class Feed {
  const Feed({this.entries = const [], this.next, this.people = const {}});

  /// The newest first.
  final List<FeedEntry> entries;

  /// Where the older ones begin. Null: this is all.
  final String? next;
  final Map<String, FormerMember> people;

  /// The newest page came again. What is older than it stays as it was, unless so much
  /// has happened meanwhile that something would be missing in between.
  Feed withNewest(FeedPage page) {
    final ids = {for (final entry in page.entries) entry.id};
    final below = page.next != null && entries.any((e) => ids.contains(e.id))
        ? entries.where((e) => e.isOlderThan(page.entries.last)).toList()
        : const <FeedEntry>[];
    return Feed(
      entries: [...page.entries, ...below],
      next: below.isEmpty ? page.next : next,
      people: _peopleWith(page),
    );
  }

  Feed withOlder(FeedPage page) {
    final ids = {for (final entry in entries) entry.id};
    return Feed(
      entries: [
        ...entries,
        ...page.entries.where((entry) => !ids.contains(entry.id)),
      ],
      next: page.next,
      people: _peopleWith(page),
    );
  }

  Map<String, FormerMember> _peopleWith(FeedPage page) => {
    ...people,
    for (final person in page.people) person.id: person,
  };
}
