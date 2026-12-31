import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:fambrella/core/ui/fb_beside.dart';
import 'package:fambrella/core/ui/fb_switch.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
import 'package:flutter/material.dart';

/// How an entry stands in a list of times.
enum FbTimeState {
  open,

  /// This is now: the time in a yellow pill, a larger title, its buttons open. One
  /// entry of a screen at most.
  lit,

  /// The same in red: somebody needs help.
  alarm,

  /// Over, taken, done: quiet.
  past,

  /// Nobody answered in time. Keeps its buttons.
  missed,
}

/// An entry of Bugün, of a history, an agenda or a medicine: the time stands on the
/// margin, the words on the second line at 76. Between entries there is only space.
class FbTimeRow extends StatelessWidget {
  /// [time] is `context.format.clock(…)`, or a word like "Gece".
  const FbTimeRow({
    required String this.time,
    required this.title,
    this.detail,
    this.state = FbTimeState.open,
    this.value,
    this.valueSpoken,
    this.trailing,
    this.actions = const [],
    this.onTap,
    super.key,
  }) : icon = null,
       leading = null,
       onTick = null;

  /// A task without a time: its circle stands where the others have their time.
  const FbTimeRow.task({
    required this.title,
    required ValueChanged<bool> this.onTick,
    bool isDone = false,
    this.detail,
    this.trailing,
    this.onTap,
    super.key,
  }) : time = null,
       icon = null,
       leading = null,
       value = null,
       valueSpoken = null,
       state = isDone ? FbTimeState.past : FbTimeState.open,
       actions = const [];

  /// Something that is going on and has no time, for example a trip: [icon] stands where
  /// the others have their time, or on a birthday a face of 28 as [leading].
  const FbTimeRow.running({
    required this.title,
    this.icon,
    this.leading,
    bool isLit = true,
    this.detail,
    this.trailing,
    this.actions = const [],
    this.onTap,
    super.key,
  }) : assert((icon == null) != (leading == null), 'Give a sign or a face'),
       time = null,
       onTick = null,
       value = null,
       valueSpoken = null,
       state = isLit ? FbTimeState.lit : FbTimeState.open;

  final String? time;
  final IconData? icon;
  final Widget? leading;
  final ValueChanged<bool>? onTick;
  final String title;

  /// One more line: "1 kapsül, tok karnına".
  final String? detail;
  final FbTimeState state;

  /// At the end of the first line: "8 sa 34 dk". Goes below the words when one line is
  /// too short for both.
  final String? value;

  /// What a screen reader says instead of [value].
  final String? valueSpoken;

  /// At the end of the first line: faces, a tick, another sign. Faces go below the words
  /// like a [value].
  final Widget? trailing;

  /// Dense buttons below the words, only while the entry is lit or missed.
  final List<Widget> actions;
  final VoidCallback? onTap;

  static const _gap = FbSpace.item;
  static const _vertical = 10.0;

  /// How wide the column of the times is. It grows with the text, so that a time always
  /// stays on one line.
  static double columnOf(BuildContext context) =>
      44 * context.textScale.clamp(1.0, 2.0);

  /// Where the words start.
  static double wordsOf(BuildContext context) =>
      FbSpace.margin + columnOf(context) + _gap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final format = context.format;
    final isLit = state == FbTimeState.lit || state == FbTimeState.alarm;
    final isPast = state == FbTimeState.past;
    // Time, title and what is at the end share one line, whatever their size.
    final line = 28 * context.textScale.clamp(1.0, 2.0);
    final hasActions =
        actions.isNotEmpty && (isLit || state == FbTimeState.missed);

    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ConstrainedBox(
          constraints: BoxConstraints(minHeight: line),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            widthFactor: 1,
            heightFactor: 1,
            child: FbWholeWords(
              child: Text(
                format.standing(title),
                style: (isLit ? t.heading : t.body).tinted(
                  isPast ? c.inkSoft : c.ink,
                ),
              ),
            ),
          ),
        ),
        if (detail != null)
          FbWholeWords(
            child: Text(
              format.standing(detail!),
              style: t.caption.tinted(c.inkSoft),
            ),
          ),
      ],
    );
    final isFaces = trailing is FbAvatarStack;

    final row = Padding(
      padding: const EdgeInsets.symmetric(vertical: _vertical),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: wordsOf(context),
            height: line,
            child: Padding(
              padding: const EdgeInsetsDirectional.only(start: FbSpace.margin),
              child: Align(
                alignment: AlignmentDirectional.centerStart,
                child: _start(context),
              ),
            ),
          ),
          Expanded(
            child: FbBeside(
              line: line,
              words: words,
              end: isFaces
                  ? trailing
                  : value == null
                  ? null
                  : FbWholeWords(
                      child: Text(
                        format.standing(value!),
                        semanticsLabel: valueSpoken,
                        style: t.caption.tabular.tinted(c.inkSoft),
                      ),
                    ),
            ),
          ),
          if (trailing != null && !isFaces)
            Container(
              constraints: BoxConstraints(minHeight: line),
              padding: const EdgeInsetsDirectional.only(start: _gap),
              child: Align(widthFactor: 1, heightFactor: 1, child: trailing),
            ),
          const SizedBox(width: FbSpace.margin),
        ],
      ),
    );

    final content = !hasActions
        ? row
        : Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              row,
              Padding(
                padding: EdgeInsetsDirectional.only(
                  start: wordsOf(context),
                  end: FbSpace.margin,
                  bottom: _vertical,
                ),
                child: Wrap(spacing: 4, runSpacing: 4, children: actions),
              ),
            ],
          );
    final tick = onTick;
    return Material(
      type: MaterialType.transparency,
      child: Stack(
        children: [
          if (onTap == null)
            MergeSemantics(child: content)
          else
            InkWell(onTap: onTap, child: content),
          // The circle is small, what one touches is not.
          if (tick != null)
            PositionedDirectional(
              start: 0,
              top: 0,
              bottom: 0,
              width: wordsOf(context),
              child: Semantics(
                checked: isPast,
                label: title,
                child: InkResponse(
                  onTap: () => tick(!isPast),
                  containedInkWell: true,
                  highlightShape: BoxShape.rectangle,
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _start(BuildContext context) {
    if (time != null) return FbTime(time!, state: state);
    if (leading != null) return leading!;
    if (icon == null) return FbCheckMark(value: state == FbTimeState.past);
    final c = context.colors;
    return state == FbTimeState.lit
        ? _LitPill(
            color: c.sun,
            child: Icon(icon, size: 20, color: c.onSun),
          )
        : Icon(icon, size: 20, color: c.inkSoft);
  }
}

/// A time on the margin.
class FbTime extends StatelessWidget {
  const FbTime(this.text, {this.state = FbTimeState.open, super.key});

  final String text;
  final FbTimeState state;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    // "2:05 PM" and "Heute" do not fit in the size of the others.
    final isLong = text.length > 5;
    final isAlarm = state == FbTimeState.alarm;
    if (isAlarm || state == FbTimeState.lit) {
      return _LitPill(
        color: isAlarm ? c.sos : c.sun,
        child: Text(
          text,
          softWrap: false,
          style: (isLong ? t.caption : t.label)
              .tinted(isAlarm ? c.onSos : c.onSun)
              .tabular,
        ),
      );
    }
    return OverflowBox(
      alignment: AlignmentDirectional.centerStart,
      maxWidth: double.infinity,
      child: Text(
        text,
        softWrap: false,
        style: (isLong ? t.caption : t.body)
            .tinted(state == FbTimeState.missed ? c.warn : c.inkSoft)
            .tabular,
      ),
    );
  }
}

/// The one coloured thing of a list. It reaches out to both sides, so that the digits or
/// the sign in it stand exactly below and above the others.
class _LitPill extends StatelessWidget {
  const _LitPill({required this.color, required this.child});

  final Color color;
  final Widget child;

  static const _side = 7.0;

  @override
  Widget build(BuildContext context) {
    final isRtl = Directionality.of(context) == TextDirection.rtl;
    return OverflowBox(
      alignment: AlignmentDirectional.centerStart,
      maxWidth: double.infinity,
      maxHeight: double.infinity,
      child: Transform.translate(
        offset: Offset(isRtl ? _side : -_side, 0),
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: color,
            borderRadius: FbRadius.fieldAll,
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: _side, vertical: 6),
            child: child,
          ),
        ),
      ),
    );
  }
}
