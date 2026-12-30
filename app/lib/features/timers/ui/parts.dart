import 'package:fambrella/features/timers/data/timer.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Whom the timer tells: whoever was chosen and is still in the family.
List<Member> peopleOf(SafetyTimer timer, FamilyState family) =>
    activeOf(timer.alertIds, family);

List<Member> activeOf(Iterable<String> ids, FamilyState family) => [
  for (final member in ids.map(family.member))
    if (member != null && member.isActive) member,
];

String namesOf(List<Member> people, FbFormat format) =>
    format.names([for (final member in people) member.name]);

/// A title that is one whole sentence and says what the page can change: these words are
/// `ink`, the others are quiet.
class ChangeableTitle extends StatelessWidget {
  const ChangeableTitle(this.text, {super.key});

  /// With the words that can change in [changeable].
  final String text;

  static const _from = '\uE000';
  static const _to = '\uE001';

  /// Marks [words] before they go into the sentence, which every language orders in its
  /// own way.
  static String changeable(String words) => '$_from$words$_to';

  @override
  Widget build(BuildContext context) {
    final style = context.type.title;
    final quiet = style.tinted(context.colors.inkSoft);
    final spans = <TextSpan>[];
    for (final part in text.split(_from)) {
      final end = part.indexOf(_to);
      if (end >= 0) {
        spans.add(TextSpan(text: part.substring(0, end), style: style));
      }
      spans.add(TextSpan(text: part.substring(end + 1), style: quiet));
    }
    return Semantics(
      header: true,
      liveRegion: true,
      child: FbWholeWords(
        balanced: true,
        child: Text.rich(TextSpan(children: spans), style: style),
      ),
    );
  }
}

/// Who is told, on the panel of an `FbPanelPage`.
class ToldFaces extends StatelessWidget {
  const ToldFaces(this.people, {super.key});

  final List<Member> people;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Row(
      mainAxisAlignment: MainAxisAlignment.center,
      spacing: 8,
      children: [
        // The sentence above has named the others.
        for (final member in people.take(4))
          FbAlertFace(
            name: member.name,
            colorIndex: member.colorIndex,
            photoUrl: member.photoUrl,
            size: 56,
          ),
      ],
    ),
  );
}
