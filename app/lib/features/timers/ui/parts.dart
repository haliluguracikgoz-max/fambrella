import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Whom the timer tells: whoever was chosen and is still in the family. When none of them
/// is, the close contacts, as the server does.
List<Member> peopleOf(SafetyTimer timer, FamilyState family) {
  final chosen = activeOf(timer.alertIds, family);
  if (chosen.isNotEmpty) return chosen;
  final person = family.member(timer.memberId);
  return person == null ? const [] : family.alarmContactsOf(person);
}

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
      // The balanced lines are narrower than the page and begin where the language does.
      child: Align(
        alignment: AlignmentDirectional.topStart,
        heightFactor: 1,
        child: FbWholeWords(
          balanced: true,
          child: Text.rich(TextSpan(children: spans), style: style),
        ),
      ),
    );
  }
}

/// Who is told, on the panel of an `FbPanelPage`.
class ToldFaces extends StatelessWidget {
  const ToldFaces(this.people, {super.key});

  final List<Member> people;

  static const _max = 5;

  @override
  Widget build(BuildContext context) {
    final shown = people.take(people.length > _max ? _max - 1 : _max);
    final more = people.length - shown.length;
    final size = people.length < _max ? 56.0 : 44.0;
    return ExcludeSemantics(
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        spacing: 8,
        children: [
          for (final member in shown)
            FbAlertFace(
              name: member.name,
              colorIndex: member.colorIndex,
              photoUrl: member.photoUrl,
              size: size,
            ),
          if (more > 0)
            Padding(
              padding: const EdgeInsets.all(4),
              child: FbMoreFaces(more, size: size),
            ),
        ],
      ),
    );
  }
}
