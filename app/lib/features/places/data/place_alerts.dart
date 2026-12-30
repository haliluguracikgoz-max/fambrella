import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// What somebody wants to hear about a person at a place.
@immutable
class Wish {
  const Wish({this.onArrive = false, this.onLeave = false});

  factory Wish.fromJson(Json json) =>
      Wish(onArrive: json.flag('onArrive'), onLeave: json.flag('onLeave'));

  final bool onArrive;
  final bool onLeave;

  bool get isNothing => !onArrive && !onLeave;

  @override
  bool operator ==(Object other) =>
      other is Wish && other.onArrive == onArrive && other.onLeave == onLeave;

  @override
  int get hashCode => Object.hash(onArrive, onLeave);
}

/// Wishes by the id of the person, for one place.
typedef Wishes = Map<String, Wish>;

/// Whose coming and going I hear of, and who hears of mine. Both by the id of the place.
@immutable
class PlaceAlerts {
  const PlaceAlerts({this.mine = const {}, this.aboutMe = const {}});

  factory PlaceAlerts.fromJson(Json json) {
    Map<String, Wishes> byPlace(String list, String person) {
      final result = <String, Wishes>{};
      for (final (placeId, memberId, wish) in json.list(
        list,
        (item) => (item.str('placeId'), item.str(person), Wish.fromJson(item)),
      )) {
        (result[placeId] ??= {})[memberId] = wish;
      }
      return result;
    }

    return PlaceAlerts(
      mine: byPlace('items', 'memberId'),
      aboutMe: byPlace('aboutMe', 'fromMemberId'),
    );
  }

  final Map<String, Wishes> mine;
  final Map<String, Wishes> aboutMe;

  PlaceAlerts withMine(String placeId, Wishes wishes) =>
      PlaceAlerts(mine: {...mine, placeId: wishes}, aboutMe: aboutMe);
}

final placeAlertsProvider = cachedRead<PlaceAlerts>(
  request: (ref) =>
      ReadRequest('${ref.watch(familyPathProvider)}/places/alerts'),
  decode: (json) => PlaceAlerts.fromJson(json! as Json),
  // Whoever does not see me does not hear of me either.
  refreshOn: const {'place.changed', 'share.changed', 'member.changed'},
);

/// What was ticked for a place and has not arrived yet. Null when everything has.
final placeWishesProvider = NotifierProvider.autoDispose
    .family<PlaceWishes, Wishes?, String>(PlaceWishes.new);

/// Every tick counts at once. While one is on its way, the next ones wait for it, and
/// then only the last state is sent: the server gets the whole list each time.
class PlaceWishes extends AutoDisposeFamilyNotifier<Wishes?, String> {
  Future<void>? _sending;

  @override
  Wishes? build(String arg) => null;

  /// Throws an [ApiError] when it could not be saved. The ticks then stand as before.
  Future<void> set(String memberId, Wish wish) async {
    final alerts = ref.read(placeAlertsProvider).valueOrNull?.value;
    final now = state ?? alerts?.mine[arg] ?? const {};
    state = {...now, memberId: wish};
    // Whoever is already waiting takes this one along.
    await (_sending ??= _send().whenComplete(() => _sending = null));
  }

  Future<void> _send() async {
    // Leaving the page in the middle must not lose a tick.
    final link = ref.keepAlive();
    try {
      Wishes? sent;
      // Another tick may come during each of the two calls.
      while (!_equals(sent, state)) {
        final wishes = sent = state!;
        await _put(wishes);
        if (!_equals(sent, state)) continue;
        await ref
            .read(placeAlertsProvider.notifier)
            .change((alerts) => alerts.withMine(arg, wishes), () async {});
      }
    } finally {
      state = null;
      link.close();
    }
  }

  Future<void> _put(Wishes wishes) {
    // Saved data may still name somebody who has left.
    final family = ref.read(familyNowProvider);
    return ref.read(apiProvider).put(
      '${ref.read(familyPathProvider)}/places/$arg/alerts',
      {
        'items': [
          for (final MapEntry(key: memberId, value: wish) in wishes.entries)
            if (!wish.isNothing && family?.member(memberId) != null)
              {
                'memberId': memberId,
                'onArrive': wish.onArrive,
                'onLeave': wish.onLeave,
              },
        ],
      },
    );
  }

  static bool _equals(Wishes? a, Wishes? b) =>
      const MapEquality<String, Wish>().equals(a, b);
}
