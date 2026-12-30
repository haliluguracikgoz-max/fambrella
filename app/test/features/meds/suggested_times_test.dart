import 'package:fambrella/features/meds/data/suggested_times.dart';
import 'package:flutter/material.dart' show TimeOfDay;
import 'package:flutter_test/flutter_test.dart';

void main() {
  TimeOfDay at(String time) {
    final [hour, minute] = time.split(':').map(int.parse).toList();
    return TimeOfDay(hour: hour, minute: minute);
  }

  List<String> offered(List<String> taken, {List<String> own = const []}) => [
    for (final TimeOfDay(:hour, :minute) in offeredTimes(
      taken.map(at).toList(),
      own: own.map(at).toList(),
    ))
      '${'$hour'.padLeft(2, '0')}:${'$minute'.padLeft(2, '0')}',
  ];

  test('nobody takes anything yet: morning, noon and evening', () {
    expect(offered([]), ['09:00', '13:00', '21:00']);
  });

  test('a time of the person takes the place of the nearest usual one', () {
    expect(offered(['09:30', '21:30', '22:00']), [
      '09:30',
      '13:00',
      '21:30',
      '22:00',
    ]);
    expect(offered(['07:00']), ['07:00', '13:00', '21:00']);
  });

  test('of many times one of each part of the day stays, the most used', () {
    expect(offered(['06:00', '08:00', '08:00', '12:00', '18:00', '23:00']), [
      '06:00',
      '08:00',
      '12:00',
      '18:00',
    ]);
  });

  test('a medicine keeps its own times, however many it has', () {
    const taken = ['09:30', '21:30', '22:00'];
    expect(offered(taken, own: ['09:30', '21:30']), [
      '09:30',
      '13:00',
      '21:30',
      '22:00',
    ]);
    const own = ['06:00', '10:00', '14:00', '18:00', '22:00'];
    expect(offered(own, own: own), own);
  });
}
