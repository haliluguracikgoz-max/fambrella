import 'package:fambrella/features/home/data/sheet_steps.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  SheetSteps steps({
    required double content,
    double? title,
    double part = 0.5,
    double rest = double.infinity,
    double answers = 0,
  }) => SheetSteps.of(
    screen: 800,
    room: 640,
    content: content,
    part: part,
    rest: rest,
    answers: answers,
    title: title,
  );

  test('a long list begins in the middle and goes up to the umbrella', () {
    expect(
      steps(content: 1200, title: 130),
      const SheetSteps(low: 130, middle: 400, high: 640),
    );
  });

  test('a sheet is never higher than what it has to say', () {
    expect(
      steps(content: 300, title: 130),
      const SheetSteps(low: 130, middle: 300, high: 300),
    );
  });

  test('what matters less waits below, and the map keeps its room', () {
    expect(
      steps(content: 900, title: 130, rest: 280),
      const SheetSteps(low: 130, middle: 280, high: 640),
    );
    expect(steps(content: 900, title: 130, rest: 460).middle, 400);
    expect(steps(content: 320, title: 130, rest: 280).middle, 320);
  });

  test('for a few pixels more nobody has to pull', () {
    expect(steps(content: 440, title: 130).middle, 440);
    expect(steps(content: 460, title: 130).middle, 400);
  });

  test('what is asked has its buttons in sight', () {
    expect(steps(content: 1200, answers: 330).middle, 400);
    expect(steps(content: 1200, answers: 480).middle, 480);
    expect(steps(content: 900, rest: 280, answers: 330).middle, 330);
    expect(steps(content: 510, answers: 480).middle, 510);
  });

  test('without a title a row and a half stays in sight', () {
    expect(steps(content: 1200).low, 112);
    expect(steps(content: 80).low, 80);
  });

  test('a title in huge text is no lower than the middle', () {
    expect(
      steps(content: 900, title: 520),
      const SheetSteps(low: 400, middle: 400, high: 640),
    );
  });

  test('knows where it rests', () {
    final sheet = steps(content: 1200, title: 130);
    expect(sheet.at(130.4, present: SheetLevel.middle), SheetLevel.low);
    expect(sheet.at(640, present: SheetLevel.middle), SheetLevel.high);
    expect(sheet.at(300, present: SheetLevel.middle), isNull);
    expect(sheet.nearest(300), SheetLevel.middle);
    expect(sheet.nearest(200), SheetLevel.low);
  });

  test('stays on its level where several are the same', () {
    final sheet = steps(content: 300, title: 130);
    expect(sheet.at(300, present: SheetLevel.high), SheetLevel.high);
    expect(sheet.at(300, present: SheetLevel.middle), SheetLevel.middle);
    expect(sheet.at(300, present: SheetLevel.low), SheetLevel.middle);
  });
}
