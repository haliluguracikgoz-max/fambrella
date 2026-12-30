import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter/foundation.dart';

/// Where somebody is, as far as we may know.
@immutable
class MemberLocation {
  const MemberLocation({
    required this.memberId,
    required this.point,
    this.approximate = false,
    this.radiusM,
  });

  factory MemberLocation.fromJson(Json json) => MemberLocation(
    memberId: json.str('memberId'),
    point: json.object('point', LocPoint.fromJson),
    approximate: json.flag('approximate'),
    radiusM: json.numberOrNull('radiusM'),
  );

  final String memberId;
  final LocPoint point;

  /// Only the area is shown, never a pin.
  final bool approximate;
  final double? radiusM;

  GeoPoint get at => GeoPoint(point.lat, point.lng);
}

/// Why we do not see somebody.
enum HiddenReason {
  /// The person who uses this phone does not share, and sharing is mutual.
  me,

  /// The other person does not share.
  them,

  /// Both share, but no position has arrived yet.
  noData,
}

@immutable
class Locations {
  const Locations({this.items = const {}, this.hidden = const {}});

  factory Locations.fromJson(Json json) => Locations(
    items: {
      for (final item in json.list('items', MemberLocation.fromJson))
        item.memberId: item,
    },
    hidden: Map.fromEntries(
      json.list(
        'hidden',
        (entry) => MapEntry(
          entry.str('memberId'),
          entry.choice('reason', HiddenReason.values, or: HiddenReason.noData),
        ),
      ),
    ),
  );

  /// By member id.
  final Map<String, MemberLocation> items;
  final Map<String, HiddenReason> hidden;

  MemberLocation? operator [](String memberId) => items[memberId];

  /// One of the two does not share. No data yet is something else.
  bool isHidden(String memberId) =>
      hidden[memberId] == HiddenReason.me ||
      hidden[memberId] == HiddenReason.them;

  /// The state of the avatar. An emergency is never covered by anything.
  FbPersonState stateOf(Member member) {
    final state = member.avatarState;
    return state == FbPersonState.ok && isHidden(member.id)
        ? FbPersonState.locationHidden
        : state;
  }

  Locations withItem(MemberLocation item) => Locations(
    items: {...items, item.memberId: item},
    hidden: {...hidden}..remove(item.memberId),
  );
}

/// The newest positions of everybody we may see. Follows the live connection.
final locationsProvider = cachedRead<Locations>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/locations'),
  decode: (json) => Locations.fromJson(json! as Json),
  refreshOn: const {'location.updated', 'share.changed', 'member.changed'},
  patch: (locations, event) => event.type == 'location.updated'
      ? locations.withItem(MemberLocation.fromJson(event.data))
      : null,
);
