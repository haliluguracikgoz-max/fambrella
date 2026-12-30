import 'package:fambrella/features/home/data/family_view.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter_test/flutter_test.dart';

const istanbul = GeoPoint(41.0082, 28.9784);
const ankara = GeoPoint(39.9334, 32.8597);
const eskisehir = GeoPoint(39.7667, 30.5256);
const berlin = GeoPoint(52.52, 13.405);
const potsdam = GeoPoint(52.39, 13.0645);

void main() {
  group('who is left out of the map of the family', () {
    test('nobody while everybody is in the same region', () {
      expect(
        farAwayFromFamily({
          'ayse': istanbul,
          'mehmet': istanbul.offset(40000, 90),
          'can': istanbul.offset(90000, 120),
        }, me: 'ayse'),
        isEmpty,
      );
    });

    test('whoever is in another country', () {
      expect(
        farAwayFromFamily({
          'ayse': istanbul,
          'mehmet': istanbul,
          'can': berlin,
        }, me: 'ayse'),
        {'can'},
      );
    });

    test('me, when I am the one who travels', () {
      expect(
        farAwayFromFamily({
          'ayse': berlin,
          'mehmet': istanbul,
          'can': istanbul,
        }, me: 'ayse'),
        {'ayse'},
      );
    });

    test('in a family of two the other one is what I want to see', () {
      expect(
        farAwayFromFamily({'ayse': istanbul, 'mehmet': berlin}, me: 'ayse'),
        {'ayse'},
      );
    });

    test('of two groups of the same size the one with me stays', () {
      expect(
        farAwayFromFamily({
          'mehmet': berlin,
          'zeynep': istanbul,
          'ayse': istanbul,
        }, me: 'ayse'),
        {'mehmet'},
      );
    });

    test('without me the order of the family decides', () {
      expect(
        farAwayFromFamily({'mehmet': berlin, 'zeynep': istanbul}, me: 'ayse'),
        {'zeynep'},
      );
    });

    test('people on the way from one to the other hold the group together', () {
      expect(
        farAwayFromFamily({
          'ayse': istanbul,
          'mehmet': ankara,
          'zeynep': eskisehir,
          'can': berlin,
          'nermin': potsdam,
        }, me: 'ayse'),
        {'can', 'nermin'},
      );
    });
  });

  group('the map looks anew', () {
    final town = [istanbul, istanbul.offset(12000, 60)];

    test('for the first positions', () {
      expect(needsNewLook(const [], town), isTrue);
    });

    test('not when there is nobody left to look at', () {
      expect(needsNewLook(town, const []), isFalse);
      expect(needsNewLook(const [], const []), isFalse);
    });

    test('not for a few steps', () {
      expect(
        needsNewLook(town, [town.first.offset(200, 270), town.last]),
        isFalse,
      );
      expect(
        needsNewLook(town, [istanbul.offset(3000, 60), town.last]),
        isFalse,
      );
    });

    test('when somebody leaves what it shows', () {
      expect(
        needsNewLook(town, [town.first, town.last.offset(2500, 60)]),
        isTrue,
      );
    });

    test('when the family has come together', () {
      expect(needsNewLook(town, [istanbul, istanbul.offset(900, 60)]), isTrue);
    });

    test('not again and again while everybody is at home', () {
      final garden = [istanbul, istanbul.offset(600, 60)];
      expect(needsNewLook(garden, [istanbul]), isFalse);
      expect(needsNewLook([istanbul], garden), isTrue);
      expect(needsNewLook([istanbul], [istanbul.offset(250, 60)]), isFalse);
    });
  });
}
