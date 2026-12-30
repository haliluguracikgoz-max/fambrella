import 'dart:async';

import 'package:fambrella/features/feed/ui/feed_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Who stands at the end of a line, also somebody who has left the family.
typedef FeedPerson = ({String name, int colorIndex, String? photoUrl});

/// One line, on the same lines as an entry of Bugün: the time on the margin, the words
/// at 76, the faces at the end.
class FeedRow extends StatelessWidget {
  const FeedRow({
    required this.time,
    required this.words,
    required this.people,
    super.key,
  });

  final String time;
  final FeedWords words;
  final List<FeedPerson> people;

  static const _face = 28.0;

  @override
  Widget build(BuildContext context) {
    final FeedWords(:title, :detail, :tone, :link) = words;
    final c = context.colors;
    final t = context.type;
    // Time, title and faces share one line, whatever their size.
    final line = _face * context.textScale.clamp(1.0, 2.0);
    final faces = _faces(context);
    // Beside very large words there is no room for faces.
    final isBelow = context.textScale > 1.5;
    return MergeSemantics(
      child: FbTap(
        onTap: link == null ? null : () => unawaited(context.push(link)),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: FbTimeRow.wordsOf(context),
                height: line,
                child: Padding(
                  padding: const EdgeInsetsDirectional.only(
                    start: FbSpace.margin,
                  ),
                  child: Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: FbTime(time),
                  ),
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ConstrainedBox(
                      constraints: BoxConstraints(minHeight: line),
                      child: Align(
                        alignment: AlignmentDirectional.centerStart,
                        heightFactor: 1,
                        child: Text(title, style: t.body),
                      ),
                    ),
                    if (detail != null)
                      Text(
                        detail,
                        style: t.caption.tabular.tinted(
                          tone == null ? c.inkSoft : tone.of(c).$2,
                        ),
                      ),
                    if (faces != null && isBelow)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: faces,
                      ),
                  ],
                ),
              ),
              if (faces != null && !isBelow)
                Padding(
                  padding: const EdgeInsetsDirectional.only(
                    start: FbSpace.item,
                  ),
                  child: SizedBox(height: line, child: faces),
                ),
              const SizedBox(width: FbSpace.margin),
            ],
          ),
        ),
      ),
    );
  }

  Widget? _faces(BuildContext context) {
    final level = words.moodLevel;
    if (level == null && people.isEmpty) return null;
    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: 6,
      children: [
        if (level != null)
          Semantics(
            label: context.l10n.moodLevel(level: '$level'),
            child: FbPicture('mood-$level', height: _face),
          ),
        if (people.isNotEmpty)
          // Nobody can hear a face.
          Semantics(
            label: context.format.names([
              for (final person in people) person.name,
            ], max: people.length),
            child: people.length > 1
                ? FbAvatarStack(people: people)
                : FbAvatar(
                    name: people.single.name,
                    colorIndex: people.single.colorIndex,
                    photoUrl: people.single.photoUrl,
                    size: _face,
                  ),
          ),
      ],
    );
  }
}
