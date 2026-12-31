import 'dart:math' as math;

import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';

/// A line of a list that people tick: a circle, the words, how many, and who does it.
/// What is ticked sinks to the end, where it stands closer and quieter.
class ListRow extends StatelessWidget {
  const ListRow({
    required this.text,
    required this.isDone,
    required this.onTick,
    this.amount,
    this.note,
    this.isLate = false,
    this.trailing,
    this.spokenTrailing,
    this.isSunk = false,
    this.hasLine = false,
    this.isLit = false,
    this.onOpen,
    super.key,
  });

  final String text;

  /// "2 kg", "3"
  final String? amount;

  /// One quiet line below, for example a day. [isLate] gives it the colour of a
  /// warning.
  final String? note;
  final bool isLate;

  /// At the end: a face, or "Kim?", and what a screen reader says for it.
  final Widget? trailing;
  final String? spokenTrailing;

  final bool isDone;

  /// It stands among what is done. A moment passes between the tick and this.
  final bool isSunk;

  /// A hairline above, for every row of a group but the first.
  final bool hasLine;

  /// Draws the eye here for a moment.
  final bool isLit;
  final ValueChanged<bool> onTick;

  /// The end of the row opens it. The rest ticks, so that nobody has to aim in the
  /// supermarket, and without this the whole row does.
  final VoidCallback? onOpen;

  /// Where the words start.
  static const words = 60.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final format = context.format;
    final duration = context.reduceMotion ? Duration.zero : FbMotion.fast;

    // Circle, first line and face share one line, whatever the size of the text.
    final line = math.max(28.0, 24 * context.textScale);
    final above = isSunk ? 10.0 : 14.0;
    Widget onLine(Widget child) => SizedBox(
      height: line,
      child: Center(widthFactor: 1, child: child),
    );

    final end = trailing == null
        ? null
        : Padding(
            padding: EdgeInsetsDirectional.fromSTEB(
              FbSpace.item,
              above,
              FbSpace.margin,
              above,
            ),
            child: onLine(trailing!),
          );
    final words = ConstrainedBox(
      constraints: BoxConstraints(minHeight: isSunk ? 48 : 56),
      child: Padding(
        padding: EdgeInsetsDirectional.fromSTEB(
          FbSpace.margin,
          above,
          end == null ? FbSpace.margin : 0,
          above,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            onLine(
              SizedBox.square(
                dimension: 26,
                child: AnimatedSwitcher(
                  duration: duration,
                  child: isSunk && isDone
                      ? Icon(FbIcons.check, size: 20, color: c.inkSoft)
                      : FbCheckMark(value: isDone),
                ),
              ),
            ),
            const SizedBox(width: ListRow.words - FbSpace.margin - 26),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ConstrainedBox(
                    constraints: BoxConstraints(minHeight: line),
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      heightFactor: 1,
                      child: AnimatedDefaultTextStyle(
                        duration: duration,
                        style: t.body.tinted(isDone ? c.inkSoft : c.ink),
                        child: Text.rich(
                          TextSpan(
                            text: format.isolate(text),
                            children: [
                              if (amount case final amount?) ...[
                                const WidgetSpan(child: SizedBox(width: 8)),
                                TextSpan(
                                  // "2 kg" stays together on one line.
                                  text: format.isolate(
                                    amount.replaceAll(' ', '\u00A0'),
                                  ),
                                  style: t.body.tinted(c.inkSoft).tabular,
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                  if (note case final note?)
                    FbWholeWords(
                      child: Text(
                        note,
                        style: t.caption.tinted(isLate ? c.warn : c.inkSoft),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
    Widget withEnd(Widget words, Widget? end) => end == null
        ? words
        : Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: words),
              end,
            ],
          );

    final open = onOpen;
    final ticks = Semantics(
      checked: isDone,
      label: [
        text,
        amount,
        note,
        if (open == null) spokenTrailing,
      ].nonNulls.join(context.format.comma),
      child: FbTap(
        onTap: () => onTick(!isDone),
        child: ExcludeSemantics(
          child: withEnd(words, open == null ? end : null),
        ),
      ),
    );
    return AnimatedContainer(
      duration: duration,
      color: isLit ? c.rainSoft : c.rainSoft.withValues(alpha: 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (!isSunk)
            SizedBox(
              height: FbSize.hairline,
              child: hasLine ? const FbHairline(indent: ListRow.words) : null,
            ),
          withEnd(
            ticks,
            open == null || end == null
                ? null
                : Semantics(
                    button: true,
                    label: spokenTrailing,
                    child: FbTap(
                      onTap: open,
                      child: ExcludeSemantics(child: end),
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}
