import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// How an SOS ended.
enum SosEnd {
  /// "Güvendeyim"
  safe,

  /// "Yanlışlıkla bastım"
  mistake,

  /// Ended by an admin for somebody they look after.
  helped,

  /// Nobody ended it for 12 hours.
  expired,
}

/// Somebody who was called for help, and what is known about them.
@immutable
class SosResponse {
  const SosResponse({
    required this.memberId,
    required this.name,
    this.isReached = false,
    this.gotSms = false,
    this.seenAt,
    this.comingAt,
  });

  factory SosResponse.fromJson(Json json) => SosResponse(
    memberId: json.str('memberId'),
    name: json.str('name'),
    isReached: json.flag('reached'),
    gotSms: json.flag('sms'),
    seenAt: json.timeOrNull('seenAt'),
    comingAt: json.timeOrNull('comingAt'),
  );

  final String memberId;

  /// Here and not only in the family: somebody on their way may have been removed.
  final String name;
  String get firstName => name.trim().split(RegExp(r'\s+')).first;
  final bool isReached;
  final bool gotSms;
  final DateTime? seenAt;
  final DateTime? comingAt;

  FbPersonState get state {
    if (comingAt != null) return FbPersonState.coming;
    if (seenAt != null) return FbPersonState.seen;
    if (isReached) return FbPersonState.reached;
    return gotSms ? FbPersonState.textMessage : FbPersonState.waiting;
  }
}

/// A point of the way since the start.
@immutable
class TrackPoint {
  const TrackPoint(this.time, this.at, this.accuracyM);

  /// `[seconds since 1970, latitude, longitude, accuracy in metres]`
  factory TrackPoint.fromJson(List<dynamic> tuple) {
    final [seconds, lat, lng, accuracy] = tuple.cast<num>();
    return TrackPoint(
      DateTime.fromMillisecondsSinceEpoch(seconds.toInt() * 1000, isUtc: true),
      GeoPoint(lat.toDouble(), lng.toDouble()),
      accuracy.toDouble(),
    );
  }

  final DateTime time;
  final GeoPoint at;
  final double accuracyM;
}

/// Somebody else's emergency, as the server tells it to those who may know of it.
@immutable
class Sos {
  const Sos({
    required this.id,
    required this.familyId,
    required this.memberId,
    required this.name,
    required this.colorIndex,
    required this.kind,
    required this.startedAt,
    this.photoUrl,
    this.phone,
    this.endedAt,
    this.endedBy,
    this.end,
    this.point,
    this.place,
    this.note,
    this.responses = const [],
    this.track = const [],
  });

  factory Sos.fromJson(Json json) {
    final person = json.object('person', (person) => person);
    return Sos(
      id: json.str('id'),
      familyId: json.str('familyId'),
      memberId: json.str('memberId'),
      name: person.str('name'),
      colorIndex: person.integer('colorIndex'),
      photoUrl: person.strOrNull('photoUrl'),
      phone: person.strOrNull('phone'),
      kind: json.choice('kind', SosKind.values, or: SosKind.sos),
      startedAt: json.time('startedAt'),
      endedAt: json.timeOrNull('endedAt'),
      endedBy: json.strOrNull('endedBy'),
      end: json['reason'] == null
          ? null
          : json.choice('reason', SosEnd.values, or: SosEnd.safe),
      point: json.objectOrNull('point', LocPoint.fromJson),
      place: json.strOrNull('place'),
      note: json.strOrNull('note'),
      responses: json.list('responses', SosResponse.fromJson),
      track: [
        for (final tuple in json['track'] as List<dynamic>? ?? const [])
          TrackPoint.fromJson(tuple as List<dynamic>),
      ],
    );
  }

  final String id;
  final String familyId;

  /// The person in danger. Name and face stand here too, because they may have left the
  /// family meanwhile and are still in danger.
  final String memberId;
  final String name;
  final int colorIndex;
  final String? photoUrl;

  /// Null when nobody may call: during a silent SOS.
  final String? phone;

  final SosKind kind;
  final DateTime startedAt;
  final DateTime? endedAt;

  /// Null when it ran out by itself.
  final String? endedBy;
  final SosEnd? end;
  final LocPoint? point;

  /// The place of the family where the person is: "Okul".
  final String? place;
  final String? note;
  final List<SosResponse> responses;

  /// Only filled when it was asked for by its id.
  final List<TrackPoint> track;

  bool get isRunning => endedAt == null;
  bool get isSilent => kind == SosKind.silent;
  String get firstName => name.trim().split(RegExp(r'\s+')).first;

  GeoPoint? get at => switch (point) {
    final point? => GeoPoint(point.lat, point.lng),
    null => null,
  };

  /// A newer position has come over the live connection.
  Sos movedTo(LocPoint point) {
    if (!isRunning || !point.at.isAfter(this.point?.at ?? startedAt)) {
      return this;
    }
    return Sos(
      id: id,
      familyId: familyId,
      memberId: memberId,
      name: name,
      colorIndex: colorIndex,
      photoUrl: photoUrl,
      phone: phone,
      kind: kind,
      startedAt: startedAt,
      point: point,
      // Its place is for the server to say. Until then nothing is better than the old one.
      note: note,
      responses: responses,
      track: [
        ...track,
        TrackPoint(point.at, GeoPoint(point.lat, point.lng), point.accuracy),
      ],
    );
  }

  SosResponse? responseOf(String memberId) {
    for (final response in responses) {
      if (response.memberId == memberId) return response;
    }
    return null;
  }
}
