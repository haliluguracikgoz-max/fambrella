import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/modules/modules.dart';

/// What there is to say about a trip: the answer first, then what it rests on.
typedef TripWords = ({String title, String? line});

extension TripFormat on FbFormat {
  /// For somebody who sees [traveller]. [question] is the one whether they are well, once
  /// it was asked, [family] says who has talked to them. [seenAt] is how old the position
  /// is on which all of this rests.
  TripWords trip(
    Trip trip,
    Member traveller, {
    FamilyState? family,
    Checkin? question,
    DateTime? seenAt,
  }) {
    final name = isolate(traveller.firstName);
    return switch (trip.status) {
      TripStatus.active => _onTheWay(trip, name, seenAt),
      TripStatus.late => _late(trip, name, family, question, seenAt),
      TripStatus.arrived => _arrived(trip, name),
      TripStatus.ended => _ended(trip, name),
    };
  }

  /// For the traveller. [followers] can see me.
  TripWords myTrip(Trip trip, List<Member> followers) {
    final names = this.names([for (final one in followers) one.firstName]);
    final endedAt = trip.endedAt;
    return switch (trip.status) {
      TripStatus.active || TripStatus.late => (
        title: _myTimeLeft(trip),
        line: _join([_where(trip), _toGo(trip)]),
      ),
      TripStatus.arrived => (
        title: l10n.tripsYouArrived,
        line: followers.isEmpty
            ? null
            : l10n.tripsTheyKnow(n: followers.length, names: names),
      ),
      TripStatus.ended => switch (trip.endedBy) {
        TripEnd.traveller => (
          title: l10n.tripsYouEnded,
          line: _join([
            if (endedAt != null) moment(endedAt),
            _stoppedShort(trip),
          ]),
        ),
        TripEnd.nobody => (title: l10n.tripsOver, line: l10n.tripsNobodyLeft),
        TripEnd.time || null => (
          title: l10n.tripsYouClosed,
          line: followers.isEmpty
              ? l10n.tripsYouNotSeen
              : l10n.tripsYouNotSeenTold(n: followers.length, names: names),
        ),
      },
    };
  }

  /// In one line, for the banner at home.
  String tripBanner(Trip trip, Member traveller, {Checkin? question}) =>
      trip.status == TripStatus.active && trip.silentSince != null
      ? l10n.tripsUnreachable(name: isolate(traveller.firstName))
      : this.trip(trip, traveller, question: question).title;

  /// "Yoldasın, 18:55 gibi"
  String myTripBanner(Trip trip) => switch (_time(trip)) {
    final time? => l10n.tripsYouAround(time: time),
    null => l10n.tripsYouAreOnTheWay,
  };

  /// "Yaklaşık 20 dk": in steps of five, as good as we know it.
  String _myTimeLeft(Trip trip) {
    final etaAt = trip.etaAt;
    if (etaAt == null) return l10n.tripsYouAreOnTheWay;
    final minutes = etaAt.difference(now).inSeconds / 60;
    final steps = (minutes / 5).round() * 5;
    return steps < 5
        ? l10n.tripsFewMinutes
        : l10n.tripsAbout(duration: duration(Duration(minutes: steps)));
  }

  TripWords _onTheWay(Trip trip, String name, DateTime? seenAt) {
    if (trip.silentSince case final since?) {
      return (
        title: name,
        line: _join([
          l10n.tripsSilent(since: this.since(since)),
          _distanceLeft(trip),
        ]),
      );
    }
    final etaAt = trip.etaAt;
    final kind = _kindOf(trip);
    final isSaid = kind != 'other' && etaAt != null;
    final awaitedAt = trip.awaitedAt;
    final later = etaAt != null && awaitedAt != null
        ? etaAt.difference(awaitedAt)
        : Duration.zero;
    return (
      title: isSaid
          ? l10n.tripsThereAround(kind: kind, name: name, time: clock(etaAt))
          : l10n.tripsOnTheWay(name: name),
      line: _join([
        if (!isSaid) _where(trip),
        if (later.inMinutes >= 5) l10n.tripsLater(duration: duration(later)),
        _toGo(trip),
        if (seenAt != null) ago(seenAt),
      ]),
    );
  }

  TripWords _late(
    Trip trip,
    String name,
    FamilyState? family,
    Checkin? question,
    DateTime? seenAt,
  ) {
    final awaitedAt = trip.awaitedAt;
    final behind = awaitedAt == null ? null : late(now.difference(awaitedAt));
    final position = switch (trip.silentSince) {
      final since? => l10n.tripsSilent(since: this.since(since)),
      null => seenAt == null ? null : l10n.tripsPosition(ago: ago(seenAt)),
    };
    final answeredAt = question?.endedAt;
    return switch (question?.state) {
      CheckinState.open when question!.hasTaken(CheckinStep.close) => (
        title: l10n.tripsNoAnswer(name: name),
        line: _join([behind, position]),
      ),
      CheckinState.open => (
        title: l10n.tripsIsLate(name: name),
        line: _join([l10n.tripsAsked, position]),
      ),
      CheckinState.help when question!.isCallForHelp => (
        title: l10n.tripsNeedsHelp(name: name),
        line: position,
      ),
      CheckinState.ok when question!.endedBy == CheckinEnd.answer => (
        title: l10n.tripsIsFine(name: name),
        line: _join([
          if (answeredAt != null) l10n.tripsAnswered(time: clock(answeredAt)),
          _toGo(trip) ?? position,
        ]),
      ),
      _ when question?.endedBy == CheckinEnd.settled => (
        title: l10n.tripsIsFine(name: name),
        line: _join([
          _whoTalked(family, question!.closedBy, answeredAt),
          _toGo(trip) ?? position,
        ]),
      ),
      _ => (
        title: l10n.tripsIsLate(name: name),
        line: _join([behind, position]),
      ),
    };
  }

  String? _whoTalked(FamilyState? family, String? id, DateTime? at) {
    final member = id == null ? null : family?.member(id);
    if (member == null || at == null) return null;
    return family!.isMe(member)
        ? l10n.tripsYouTalked(time: clock(at))
        : l10n.tripsTalked(name: isolate(member.firstName), time: clock(at));
  }

  TripWords _arrived(Trip trip, String name) {
    final endedAt = trip.endedAt;
    final over = endedAt == null
        ? l10n.tripsOver
        : l10n.tripsOverAt(time: moment(endedAt));
    final kind = _kindOf(trip);
    // Later they may be anywhere.
    final isStillTrue =
        endedAt != null && now.difference(endedAt) < const Duration(hours: 1);
    return kind != 'other' && isStillTrue
        ? (title: l10n.tripsIsThere(kind: kind, name: name), line: over)
        : (
            title: l10n.tripsHasArrived(name: name),
            line: _join([place(trip.goal.name, trip.goal.kind), over]),
          );
  }

  TripWords _ended(Trip trip, String name) {
    final at = switch (trip.endedAt) {
      final endedAt? => moment(endedAt),
      null => null,
    };
    return switch (trip.endedBy) {
      TripEnd.traveller => (
        title: l10n.tripsHasEnded(name: name),
        line: _join([at, _stoppedShort(trip)]),
      ),
      TripEnd.nobody => (title: name, line: l10n.tripsOver),
      TripEnd.time || null => (
        title: name,
        line: at == null ? l10n.tripsNotSeen : l10n.tripsClosed(time: at),
      ),
    };
  }

  /// "Kuzguncuk, 18:55 gibi"
  String _where(Trip trip) {
    final place = this.place(trip.goal.name, trip.goal.kind);
    return switch (_time(trip)) {
      final time? => l10n.tripsPlaceAround(place: place, time: time),
      null => switch (trip.dueAt) {
        final dueAt? => l10n.tripsPlaceUntil(place: place, time: clock(dueAt)),
        null => place,
      },
    };
  }

  String? _time(Trip trip) => switch (trip.etaAt) {
    final etaAt? => clock(etaAt),
    null => null,
  };

  /// "900 m kaldı"
  String? _toGo(Trip trip) => switch (trip.remainingM) {
    final metres? => l10n.tripsToGo(way: distance(metres)),
    null => null,
  };

  /// The same without a promise that they are still moving: "evden 900 m".
  String? _distanceLeft(Trip trip) => switch (trip.remainingM) {
    final metres? when _kindOf(trip) == 'home' => l10n.tripsFromHome(
      way: distance(metres),
    ),
    _ => _toGo(trip),
  };

  /// Where somebody was who ended the trip.
  String? _stoppedShort(Trip trip) => switch (trip.remainingM) {
    final metres? when _kindOf(trip) == 'home' => l10n.tripsFromHome(
      way: distance(metres),
    ),
    final metres? => l10n.tripsStoppedShort(
      place: place(trip.goal.name, trip.goal.kind),
      way: distance(metres),
    ),
    null => place(trip.goal.name, trip.goal.kind),
  };

  /// There is a sentence only for our own words.
  String _kindOf(Trip trip) =>
      isOurWord(trip.goal.name) ? trip.goal.kind.name : 'other';

  /// A line of its own. What stands first may begin with a small letter in the texts,
  /// because elsewhere it stands second.
  String? _join(List<String?> parts) {
    final said = [...parts.nonNulls];
    return said.isEmpty ? null : sentence(said.join(' · '));
  }
}
