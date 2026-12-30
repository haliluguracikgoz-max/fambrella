import 'package:fambrella/features/sos/data/sos.dart';
import 'package:fambrella/modules/modules.dart';

/// What the family reads about an emergency of one of them. A name never meets a
/// suffix.
extension SosWords on Sos {
  /// The best answer to "What is wrong?", and later to "How did it end?".
  ///
  /// [nameOf] knows the people of the family. [isMine] when it is about the person who
  /// reads it, for example on their other phone.
  String title(
    FbFormat format, {
    required String? Function(String memberId) nameOf,
    bool isMine = false,
    String? myId,
  }) {
    final l10n = format.l10n;
    if (isMine) return isRunning ? l10n.sosRunning : l10n.sosOver;
    final who = format.isolate(name);
    if (isRunning) {
      return kind == SosKind.crash
          ? l10n.sosMayHaveCrashed(name: who)
          : l10n.sosNeedsHelp(name: who);
    }
    switch (end) {
      case SosEnd.safe || null:
        return l10n.sosIsSafe(name: who);
      case SosEnd.mistake:
        return l10n.sosWasMistake(name: who);
      case SosEnd.expired:
        return l10n.sosRanOut;
      case SosEnd.helped:
        final admin = endedBy;
        final name = admin == null || admin == myId ? null : nameOf(admin);
        return name == null
            ? l10n.sosOver
            : l10n.sosEndedBy(name: format.isolate(name));
    }
  }

  /// "Okul", "Evden 1,2 km". Null while nobody knows where the person is.
  String? where(FbFormat format, List<Place> places) {
    final at = this.at;
    if (at == null) return null;
    if (place case final place?) return format.isolate(place);
    return whereIs(at, format, places);
  }

  /// "Evden 1,2 km, 5 dakikadır". For an old position its age: whoever drives there has
  /// to know it.
  String line(FbFormat format, List<Place> places) {
    final l10n = format.l10n;
    if (endedAt case final endedAt?) {
      // "dün 21:41–22:03", and only the clock for today.
      final times = format.sentence(
        '${format.moment(startedAt)}\u2013${format.clock(endedAt)}',
      );
      return end == SosEnd.expired
          ? l10n.corePlaceSince(place: l10n.sosNobodyEnded, since: times)
          : times;
    }
    final where = this.where(format, places);
    if (where == null) {
      return l10n.corePlaceSince(
        place: l10n.sosNoLocation,
        since: format.since(startedAt),
      );
    }
    return l10n.corePlaceSince(
      place: where,
      since: isOldPosition(format.now)
          ? format.ago(point!.at)
          : format.since(startedAt),
    );
  }

  /// The phone sends one every few seconds. After two minutes something is in the way.
  bool isOldPosition(DateTime now) => switch (point) {
    final point? => now.difference(point.at) > const Duration(minutes: 2),
    null => false,
  };
}

/// The nearest place that everybody knows.
String whereIs(GeoPoint at, FbFormat format, List<Place> places) {
  for (final place in places) {
    if (place.at.distanceTo(at) <= place.radiusM) {
      return format.isolate(place.name);
    }
  }
  final homes = [
    for (final place in places)
      if (place.kind == PlaceKind.home) place.at.distanceTo(at),
  ]..sort();
  return homes.isEmpty
      ? format.l10n.coreOnTheMap
      : format.l10n.coreFromHome(distance: format.distance(homes.first));
}

/// 40.97890, 29.03500: as one reads it out to the emergency services, in every language.
String coordinates(GeoPoint at, FbFormat format) => format.isolate(
  '${at.lat.toStringAsFixed(5)}, ${at.lng.toStringAsFixed(5)}',
);

/// The way since the start in a few lines: a new one only when the person was somewhere
/// else, and always the last.
List<TrackPoint> stopsOf(List<TrackPoint> track, {int max = 12}) {
  if (track.length < 2) return track;
  var step = 150.0;
  while (true) {
    final stops = [track.first];
    for (final point in track.skip(1)) {
      if (point.at.distanceTo(stops.last.at) >= step) stops.add(point);
    }
    if (stops.last != track.last) {
      // Close to the one before: that one was only on the way to the last.
      if (stops.length > 1 && track.last.at.distanceTo(stops.last.at) < step) {
        stops.removeLast();
      }
      stops.add(track.last);
    }
    if (stops.length <= max) return stops;
    step *= 1.5;
  }
}
