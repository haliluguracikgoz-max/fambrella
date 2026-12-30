import 'package:fambrella/features/trips/data/setting_off.dart';
import 'package:fambrella/features/trips/data/trip.dart';

import '../../support/app.dart';
import 'trips.dart';

void main() {
  final family = FamilyState.fromJson(familyJson());

  Trip trip(String place, Duration started, [List<String>? followers]) =>
      Trip.fromJson(
        tripJson(
          who: 'ayse',
          place: place,
          started: started,
          followers: followers ?? ['mehmet'],
          status: 'arrived',
          ended: started,
        ),
      );

  Habit habit(
    List<Trip> trips, {
    Set<String> offered = const {'home', 'school', 'grandparents'},
    List<String> close = const ['nermin', 'gone'],
    DateTime? now,
  }) => Habit.from(
    trips,
    now: now ?? shotTime,
    offered: offered,
    others: family.others,
    closeContactIds: close,
  );

  const day = Duration(days: 1);
  const hour = Duration(hours: 1);

  test('the first time only the close contacts are chosen', () {
    final first = habit(const []);
    expect(first.placeId, isNull);
    expect(first.followerIds, {'nermin'});
  });

  test('the place of the last trip at this hour of the day', () {
    final trips = [
      trip('home', hour * 15),
      trip('school', day + const Duration(minutes: 40)),
      trip('grandparents', day * 2),
    ];
    expect(habit(trips).placeId, 'school');
    // One cannot go where one is.
    expect(
      habit(trips, offered: {'home', 'grandparents'}).placeId,
      'grandparents',
    );
    expect(habit([trip('home', hour * 15)]).placeId, isNull);
  });

  test('an hour of the day goes on across midnight', () {
    final night = DateTime(2026, 12, 30, 0, 20);
    final trips = [
      trip('home', shotTime.difference(DateTime(2026, 12, 28, 23, 30))),
    ];
    expect(habit(trips, now: night).placeId, 'home');
  });

  test('whoever could see the last trip may see this one', () {
    expect(
      habit([
        trip('home', day, ['zeynep', 'mehmet']),
        trip('home', day * 2, ['kemal']),
      ]).followerIds,
      {'zeynep', 'mehmet'},
    );
    // They have all left the family.
    expect(
      habit([
        trip('home', day, ['gone']),
      ]).followerIds,
      {'nermin'},
    );
  });

  test('what is most likely stands on top, the others keep their order', () {
    final places = readList(placesJson(), Place.fromJson);
    List<String> sorted(Habit habit, {String? first}) => [
      for (final place in habit.sort(places, first: first)) place.id,
    ];
    final some = habit([trip('school', hour), trip('grandparents', day)]);
    expect(sorted(some), [
      'school',
      'grandparents',
      'home',
      'office',
      'primary',
    ]);
    expect(sorted(some, first: 'primary').take(2), ['primary', 'school']);
    expect(sorted(habit(const [])), [for (final place in places) place.id]);
  });
}
