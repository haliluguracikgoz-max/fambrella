import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/family/member.dart';
import 'package:fambrella/domain/history/history_day.dart';
import 'package:fambrella/domain/places/place_words.dart';
import 'package:fambrella/domain/places/places.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// A day of somebody in words.
extension DayWords on FbFormat {
  /// "Mehmet dün 2 yerdeydi", "Bugün hep evdeydin".
  String dayTitle(HistoryDay day, Member member, {required bool isMe}) {
    final name = isolate(member.name);
    final today = DateTime(now.year, now.month, now.day);
    final when = day.day == today
        ? 'today'
        : day.day == DateTime(now.year, now.month, now.day - 1)
        ? 'yesterday'
        : 'other';

    final place = day.wholeDay?.place;
    if (place != null &&
        place.kind != PlaceKind.other &&
        isOurWord(place.name)) {
      final kind = place.kind.name;
      return isMe
          ? l10n.historyMeAlways(day: when, place: kind)
          : l10n.historyAlways(day: when, place: kind, name: name);
    }
    final n = day.places.length;
    if (n == 0) {
      return isMe
          ? l10n.historyMeMoving(day: when)
          : l10n.historyMoving(day: when, name: name);
    }
    return isMe
        ? l10n.historyMyPlaces(day: when, n: n)
        : l10n.historyPlaces(day: when, n: n, name: name);
  }

  /// "İş", "Evden 1,2 km", "Araçla 6,9 km", "Kayıt yok".
  String dayPart(DayPart part, List<Place> places) => switch (part) {
    Stay(place: PlaceVisit(:final name, :final kind)) => place(name, kind),
    Stay(:final at) => fromHome(at, places) ?? l10n.historyUnnamed,
    Move(kind: MoveKind.walking, :final distanceM) => l10n.historyOnFoot(
      distance: distance(distanceM),
    ),
    Move(kind: MoveKind.vehicle, :final distanceM) => l10n.historyByVehicle(
      distance: distance(distanceM),
    ),
    Move(:final distanceM) => distance(distanceM),
    Gap() => l10n.historyNoRecord,
  };
}

/// What somebody did on a day, the newest first: where they stayed in ink, ways and what
/// is not known quietly between.
class DayRows extends ConsumerWidget {
  const DayRows(
    this.day, {
    this.lit,
    this.litKey,
    this.onTap,
    this.switchedOffAt,
    super.key,
  });

  final HistoryDay day;

  /// The stay that is lit on the map, and what its row is found by.
  final Stay? lit;
  final Key? litKey;

  /// A stay or a way. Nobody can look at what is not known.
  final ValueChanged<DayPart>? onTap;

  /// When somebody switched the protection off, if that is why nothing is known since
  /// then. Only for where the family is told so anyway: a gap of the history never says
  /// where it comes from.
  final DateTime? switchedOffAt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final places = ref.watch(placesProvider).valueOrNull?.value ?? const [];
    return FbLiveBuilder(
      builder: (context) {
        final format = context.format;
        final off = switchedOffAt;
        final parts = day.parts;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (off != null && !off.isBefore(day.day))
              FbTimeRow(
                time: format.clock(off),
                title: context.l10n.historySwitchedOff,
                state: FbTimeState.past,
              ),
            for (final part
                in off != null && parts.lastOrNull is Gap
                    ? parts.reversed.skip(1)
                    : parts.reversed)
              FbTimeRow(
                key: part == lit ? litKey : null,
                time: day.beganBefore(part)
                    ? context.l10n.historyNight
                    : format.clock(part.from),
                title: format.dayPart(part, places),
                state: part == lit
                    ? FbTimeState.lit
                    : part is Stay
                    ? FbTimeState.open
                    : FbTimeState.past,
                trailing: day.beganBefore(part) || day.goesOn(part)
                    ? null
                    : _Length(part.duration),
                onTap: onTap == null || part is Gap ? null : () => onTap!(part),
              ),
          ],
        );
      },
    );
  }
}

/// In the place of [DayRows] until the day is known.
class DaySkeleton extends StatelessWidget {
  const DaySkeleton({this.count = 5, super.key});

  final int count;

  static const _widths = [44.0, 148.0, 72.0, 160.0, 96.0];

  @override
  Widget build(BuildContext context) => FbSkeletonPulse(
    child: Padding(
      padding: FbSpace.page,
      child: Column(
        children: [
          for (final width in _widths.take(count))
            SizedBox(
              height: 48,
              child: Row(
                children: [
                  const FbSkeleton(width: 40),
                  const SizedBox(width: 16),
                  FbSkeleton(width: width),
                ],
              ),
            ),
        ],
      ),
    ),
  );
}

class _Length extends StatelessWidget {
  const _Length(this.length);

  final Duration length;

  @override
  Widget build(BuildContext context) => Text(
    context.format.duration(length).replaceAll(' ', '\u00A0'),
    style: context.type.caption.tabular.tinted(context.colors.inkSoft),
    semanticsLabel: context.format.spokenDuration(length),
  );
}
