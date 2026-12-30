import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/material.dart';

/// Small faces at the end of a line. Null when there are none.
FbAvatarStack? facesOf(List<Member> people, {double size = 28, int max = 4}) =>
    people.isEmpty
    ? null
    : FbAvatarStack(
        size: size,
        max: max,
        people: [
          for (final member in people)
            (
              name: member.name,
              colorIndex: member.colorIndex,
              photoUrl: member.photoUrl,
            ),
        ],
      );

/// One line on the map about [people], in the form of `places/trip-banner`: their faces, in
/// the words of the page it opens. For a `HomeBanner`.
class PeopleBanner extends StatelessWidget {
  const PeopleBanner({
    required this.people,
    required this.title,
    required this.onTap,
    this.action,
    this.isUrgent = false,
    super.key,
  });

  final List<Member> people;
  final String title;
  final VoidCallback onTap;

  /// Instead of the arrow. Where the words need the whole line it stands below them.
  final Widget? action;

  /// Red: somebody is in danger.
  final bool isUrgent;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (fill, ink) = isUrgent
        ? (c.sos, c.onSos)
        : (
            // On the dark map `card` is hardly to be seen.
            c.isDark ? c.line : c.card,
            c.ink,
          );
    final words = Row(
      mainAxisSize: action == null ? MainAxisSize.max : MainAxisSize.min,
      spacing: FbSpace.item,
      children: [
        facesOf(people, size: 36, max: 3) ??
            const SizedBox.square(
              dimension: 36,
              child: FbPicture('mark-small', height: 32),
            ),
        Flexible(
          fit: action == null ? FlexFit.tight : FlexFit.loose,
          child: FbWholeWords(
            child: Text(title, style: context.type.label.tinted(ink)),
          ),
        ),
        if (action == null)
          Icon(FbIcons.caretRight, size: 16, color: isUrgent ? ink : c.inkSoft),
      ],
    );
    return Semantics(
      container: true,
      liveRegion: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: FbRadius.cardAll,
          boxShadow: [fbShadow(context)],
        ),
        child: FbTap(
          onTap: onTap,
          color: fill,
          borderRadius: FbRadius.cardAll,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 56),
            child: Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(10, 8, 12, 8),
              child: action == null
                  ? words
                  : SizedBox(
                      width: double.infinity,
                      child: OverflowBar(
                        alignment: MainAxisAlignment.spaceBetween,
                        spacing: FbSpace.item,
                        overflowSpacing: 4,
                        overflowAlignment: OverflowBarAlignment.start,
                        children: [words, action!],
                      ),
                    ),
            ),
          ),
        ),
      ),
    );
  }
}
