import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter/foundation.dart';

/// How much of the position another person sees, the most first.
enum ShareMode { precise, approximate, off }

/// How much somebody shows to one other person.
@immutable
class Share {
  const Share({
    required this.mode,
    this.isChosen = true,
    this.temporary,
    this.until,
  });

  factory Share.fromJson(Json json) {
    final temp = json.objectOrNull('temp', (temp) => temp);
    return Share(
      mode: json.choice('mode', ShareMode.values, or: ShareMode.off),
      isChosen: json.flag('chosen', or: true),
      temporary: temp?.choice('mode', ShareMode.values, or: ShareMode.off),
      until: temp?.time('until'),
    );
  }

  final ShareMode mode;

  /// False as long as [mode] is only what one joined with, which nobody was told.
  final bool isChosen;

  /// Instead of [mode] until [until].
  final ShareMode? temporary;
  final DateTime? until;

  ShareMode get now => at(clock.now());

  /// When the present setting ends by itself. Null when it stays.
  DateTime? get ends =>
      temporary != null && until != null && until!.isAfter(clock.now())
      ? until
      : null;

  ShareMode at(DateTime time) =>
      temporary != null && until != null && until!.isAfter(time)
      ? temporary!
      : mode;

  /// Whether [next] shows less than this, now or later. The admins hear of it when a
  /// child does that to one of them. A first answer is held against exact sharing, the
  /// same as on the server.
  bool isLimitedBy(Share next) {
    final isFirstAnswer = next.isChosen && !isChosen;
    // A setting only changes at its ends, so there is nothing else to look at.
    return [clock.now(), ?ends, ?next.ends].any((time) {
      final before = isFirstAnswer ? ShareMode.precise : at(time);
      return next.at(time).index > before.index;
    });
  }

  /// Both show the same, now and later.
  bool isLike(Share other) =>
      mode == other.mode &&
      now == other.now &&
      ends?.toUtc() == other.ends?.toUtc();
}

/// What I decide about my position.
@immutable
class ShareChange {
  /// For good, or until [until]. Afterwards the earlier setting returns.
  const ShareChange(ShareMode this.mode, {this.until});

  /// Ends what was only for a while, now.
  const ShareChange.back() : mode = null, until = null;

  final ShareMode? mode;
  final DateTime? until;

  /// The body of `PUT /shares` and `PUT /shares/:memberId`.
  Json get json => switch ((mode, until)) {
    (null, _) => {'temp': null},
    (final mode?, null) => {'mode': mode.wire},
    (final mode?, final until?) => {
      'temp': {'mode': mode.wire, 'until': timeToJson(until)},
    },
  };

  Share appliedTo(Share before) => switch ((mode, until)) {
    (null, _) => Share(mode: before.mode, isChosen: before.isChosen),
    (final mode?, null) => Share(mode: mode),
    (final mode?, final until?) => Share(
      mode: before.mode,
      isChosen: before.isChosen,
      temporary: mode == before.mode ? null : mode,
      until: mode == before.mode ? null : until,
    ),
  };
}

/// Sharing between me and one other member. It only works when both share.
@immutable
class MemberShare {
  const MemberShare({
    required this.memberId,
    required this.mine,
    required this.theirs,
  });

  factory MemberShare.fromJson(Json json) => MemberShare(
    memberId: json.str('memberId'),
    mine: json.object('mine', Share.fromJson),
    theirs: json.object(
      'theirs',
      (theirs) => theirs.choice('mode', ShareMode.values, or: ShareMode.off),
    ),
  );

  final String memberId;
  final Share mine;
  final ShareMode theirs;

  /// We see each other, exactly or approximately.
  bool get isMutual => isOn && theirs != ShareMode.off;

  /// I share, whatever the other one does.
  bool get isOn => mine.now != ShareMode.off;
}

/// Who sees me, and what they see.
@immutable
class Shares {
  const Shares({this.items = const [], this.myCircle});

  factory Shares.fromJson(Json json) => Shares(
    items: json.list('items', MemberShare.fromJson),
    myCircle: json.objectOrNull(
      'myCircle',
      (circle) => (
        at: GeoPoint(circle.number('lat'), circle.number('lng')),
        radiusM: circle.number('radiusM'),
      ),
    ),
  );

  final List<MemberShare> items;

  /// What everybody sees, or would see, with whom I share approximately. Null as long
  /// as nobody knows where I am.
  final ({GeoPoint at, double radiusM})? myCircle;

  MemberShare? operator [](String memberId) =>
      items.firstWhereOrNull((share) => share.memberId == memberId);

  /// How many people see me. I see the same people.
  int get seenBy => items.where((share) => share.isMutual).length;

  /// With what I have just decided, towards [memberId] or towards everybody.
  Shares after(ShareChange change, {String? memberId}) => Shares(
    myCircle: myCircle,
    items: [
      for (final share in items)
        if (memberId == null || share.memberId == memberId)
          MemberShare(
            memberId: share.memberId,
            mine: change.appliedTo(share.mine),
            theirs: share.theirs,
          )
        else
          share,
    ],
  );
}

final sharesProvider = cachedRead<Shares>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/shares'),
  decode: (json) => Shares.fromJson(json! as Json),
  refreshOn: const {'share.changed', 'member.changed'},
);
