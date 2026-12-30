import 'dart:async';

import 'package:fambrella/features/feed/ui/feed_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';

/// Who stands at the end of a line, also somebody who has left the family.
typedef FeedPerson = ({String name, int colorIndex, String? photoUrl});

/// One line, on the same lines as an entry of Bugün: the time on the margin, the words
/// at 76, the faces at the end. The words lead to where the thing lives, the faces to
/// everything these people did.
class FeedRow extends StatelessWidget {
  const FeedRow({
    required this.time,
    required this.words,
    required this.people,
    this.onPeople,
    this.peopleLabel,
    super.key,
  }) : assert(onPeople == null || peopleLabel != null, 'Say what it does');

  final String time;
  final FeedWords words;
  final List<FeedPerson> people;

  /// The faces were touched, and what that does in words.
  final VoidCallback? onPeople;
  final String? peopleLabel;

  /// Above and below, and around the faces: 28 and twice 10 are 48 for the finger.
  static const _air = 10.0;

  @override
  Widget build(BuildContext context) {
    final FeedWords(:moodLevel, :link) = words;
    // What people have written keeps its own direction.
    final title = context.format.isolate(words.title);
    final detail = switch (words.detail) {
      null => null,
      final detail => context.format.isolate(detail),
    };
    final c = context.colors;
    final t = context.type;
    // Time, title and faces share one line, whatever their size.
    final line = _Faces.size * context.textScale.clamp(1.0, 2.0);
    final start = FbTimeRow.wordsOf(context);
    final titleStyle = t.body.tinted(words.titleTone?.of(c).$2 ?? c.ink);
    final detailStyle = t.caption.tabular.tinted(
      words.detailTone?.of(c).$2 ?? c.inkSoft,
    );

    final faces = moodLevel == null && people.isEmpty
        ? null
        : _Faces(
            moodLevel: moodLevel,
            people: people,
            height: line + 2 * _air,
            onTap: onPeople,
          );
    // A word is never broken. Before that the faces go below the words.
    final room =
        MediaQuery.sizeOf(context).width -
        start -
        (faces?.width ?? 0) -
        FbSpace.item -
        FbSpace.margin;
    final isBelow =
        faces != null &&
        (_longestWord(context, title, titleStyle) > room ||
            _longestWord(context, detail ?? '', detailStyle) > room);

    final choosePerson = switch (peopleLabel) {
      null => null,
      final label => CustomSemanticsAction(label: label),
    };

    return MergeSemantics(
      child: Semantics(
        customSemanticsActions: {?choosePerson: ?onPeople},
        child: FbTap(
          onTap: link == null ? null : () => unawaited(context.push(link)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: start,
                    height: line + 2 * _air,
                    padding: const EdgeInsetsDirectional.only(
                      start: FbSpace.margin,
                    ),
                    alignment: AlignmentDirectional.centerStart,
                    child: FbTime(time),
                  ),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: _air),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            constraints: BoxConstraints(minHeight: line),
                            alignment: AlignmentDirectional.centerStart,
                            child: Text(title, style: titleStyle),
                          ),
                          if (detail != null) Text(detail, style: detailStyle),
                        ],
                      ),
                    ),
                  ),
                  if (faces != null && !isBelow)
                    Padding(
                      padding: const EdgeInsetsDirectional.only(
                        start: FbSpace.item - _air,
                        end: FbSpace.margin - _air,
                      ),
                      child: faces,
                    )
                  else
                    const SizedBox(width: FbSpace.margin),
                ],
              ),
              if (isBelow)
                Padding(
                  padding: EdgeInsetsDirectional.only(start: start - _air),
                  child: faces,
                ),
            ],
          ),
        ),
      ),
    );
  }

  static double _longestWord(
    BuildContext context,
    String text,
    TextStyle style,
  ) {
    final painter = TextPainter(
      text: TextSpan(text: text, style: style),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout();
    final width = painter.minIntrinsicWidth;
    painter.dispose();
    return width;
  }
}

/// The mood, and who it was.
class _Faces extends StatelessWidget {
  const _Faces({
    required this.moodLevel,
    required this.people,
    required this.height,
    required this.onTap,
  });

  static const size = 28.0;
  static const _gap = 6.0;
  static const _most = 5;

  final int? moodLevel;
  final List<FeedPerson> people;
  final double height;
  final VoidCallback? onTap;

  /// Without the air around them.
  double get width =>
      (moodLevel == null ? 0 : size + _gap) +
      size * (1 + 0.76 * (people.length.clamp(1, _most) - 1));

  @override
  Widget build(BuildContext context) => Semantics(
    // Nobody can hear a face.
    label: [
      if (moodLevel != null) context.l10n.moodLevel(level: '$moodLevel'),
      context.format.names([
        for (final person in people) person.name,
      ], max: people.length),
    ].join(', '),
    child: ExcludeSemantics(
      child: FbTap(
        onTap: onTap,
        borderRadius: BorderRadius.circular(height / 2),
        child: Container(
          height: height,
          padding: const EdgeInsets.symmetric(horizontal: FeedRow._air),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            spacing: _gap,
            children: [
              if (moodLevel != null) FbPicture('mood-$moodLevel', height: size),
              if (people.length > 1)
                FbAvatarStack(people: people, max: _most)
              else
                for (final person in people)
                  FbAvatar(
                    name: person.name,
                    colorIndex: person.colorIndex,
                    photoUrl: person.photoUrl,
                    size: size,
                  ),
            ],
          ),
        ),
      ),
    ),
  );
}
