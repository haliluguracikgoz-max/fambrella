import 'package:fambrella/app/feature_modules.dart';
import 'package:fambrella/features/mood/mood_module.dart';
import 'package:fambrella/features/today/data/today_sources.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';

/// Stands in for the medicines, the calendar and the lists, which have their own tests.
/// Bugün only sees what they hand over.
TodayItem dose(
  int hour,
  int minute,
  TodayStatus status, {
  String name = 'Antibiyotik',
  VoidCallback? onTaken,
}) => TodayItem(
  id: 'dose-$name-$hour:$minute',
  at: todayAt(hour, minute),
  status: status,
  title: name,
  detail: '1 kapsül, tok karnına',
  actions: (_) => [
    FbButton('Aldım', dense: true, expand: false, onPressed: onTaken ?? () {}),
    FbButton.quiet('10 dk ertele', dense: true, onPressed: () {}),
  ],
);

TodayItem event(
  int hour,
  int minute,
  String title, {
  String? place,
  List<Member> people = const [],
  TodayStatus status = TodayStatus.open,
}) => TodayItem(
  id: 'event-$title',
  at: todayAt(hour, minute),
  status: status,
  title: title,
  detail: place,
  people: people,
);

TodayItem birthday(String title) =>
    TodayItem(id: 'event-$title', icon: FbIcons.cake, title: title);

TodayItem task(
  String title, {
  DateTime? at,
  bool isDone = false,
  ValueChanged<bool>? onTick,
}) => TodayItem(
  id: 'task-$title',
  at: at,
  title: title,
  status: isDone ? TodayStatus.done : TodayStatus.open,
  onTick: onTick ?? (_) {},
);

TodayItem trip(String title) => TodayItem(
  id: 'trip',
  status: TodayStatus.running,
  icon: FbIcons.path,
  title: title,
  detail: '12 dk sonra varış',
);

TodayItem question(String title) => TodayItem(
  id: 'question',
  status: TodayStatus.due,
  icon: FbIcons.handWaving,
  title: title,
  actions: (_) => [
    FbButton('İyiyim', dense: true, expand: false, onPressed: () {}),
    FbButton.quiet('Yardım lazım', dense: true, onPressed: () {}),
  ],
);

DateTime todayAt(int hour, [int minute = 0]) =>
    DateTime(shotTime.year, shotTime.month, shotTime.day, hour, minute);

/// The app with a day of which only this is known, and with the question about the mood.
/// What the real features would add stays out, so nothing here changes with them.
void teachToday(
  TestApp app, {
  TodayItems Function(BuildContext context, WidgetRef ref)? items,
  List<TodayAdd> adds = const [],
}) => app.replace.addAll([
  todaySourcesProvider.overrideWithValue([
    TodaySource(items: items, adds: adds),
    moodModule.today!,
  ]),
  featureModulesProvider.overrideWithValue([
    ...featureModules,
    FeatureModule(
      name: 'sample',
      routes: [
        for (final add in adds)
          GoRoute(
            path: add.path,
            builder: (_, _) => FbPage(title: add.path, body: const SizedBox()),
          ),
      ],
    ),
  ]),
]);

List<Member> people(WidgetRef ref, List<String> ids) => [
  for (final id in ids) ?ref.watch(memberProvider(id)),
];
