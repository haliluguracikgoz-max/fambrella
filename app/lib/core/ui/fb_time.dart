import 'dart:async';

import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/material.dart';

/// Builds its part of the screen again as time goes by, for everything that says
/// "5 min ago". Nothing ticks behind another page.
class FbLiveBuilder extends StatefulWidget {
  const FbLiveBuilder({
    required this.builder,
    this.every = const Duration(seconds: 15),
    super.key,
  });

  final WidgetBuilder builder;
  final Duration every;

  @override
  State<FbLiveBuilder> createState() => _FbLiveBuilderState();
}

class _FbLiveBuilderState extends State<FbLiveBuilder> {
  Timer? _timer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (TickerMode.valuesOf(context).enabled) {
      _start();
    } else {
      _timer?.cancel();
      _timer = null;
    }
  }

  @override
  void didUpdateWidget(FbLiveBuilder oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.every != widget.every && _timer != null) _start();
  }

  void _start() {
    _timer?.cancel();
    _timer = Timer.periodic(widget.every, (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.builder(context);
}

/// Text that depends on the time of day and keeps itself up to date.
///
/// ```dart
/// FbLiveText((context, format) => format.ago(point.at))
/// ```
class FbLiveText extends StatelessWidget {
  const FbLiveText(
    this.text, {
    this.style,
    this.every = const Duration(seconds: 15),
    this.sentence = false,
    this.spoken,
    this.textAlign,
    this.maxLines,
    super.key,
  });

  /// "5 min ago"
  factory FbLiveText.ago(
    DateTime time, {
    TextStyle? style,
    bool sentence = true,
    Key? key,
  }) => FbLiveText(
    (_, format) => format.ago(time),
    style: style,
    sentence: sentence,
    key: key,
  );

  /// "for 2 hr"
  factory FbLiveText.since(
    DateTime time, {
    TextStyle? style,
    bool sentence = true,
    Key? key,
  }) => FbLiveText(
    (_, format) => format.since(time),
    style: style,
    sentence: sentence,
    key: key,
  );

  /// 4:05, every second, down to 0:00.
  factory FbLiveText.countdown(DateTime until, {TextStyle? style, Key? key}) =>
      FbLiveText(
        (_, format) => format.countdown(until.difference(format.now)),
        spoken: (_, format) =>
            format.spokenDuration(until.difference(format.now)),
        every: const Duration(seconds: 1),
        style: style,
        key: key,
      );

  final String Function(BuildContext context, FbFormat format) text;

  /// Said instead of [text] by a screen reader.
  final String Function(BuildContext context, FbFormat format)? spoken;
  final TextStyle? style;
  final Duration every;

  /// Starts with a capital letter, because it stands alone.
  final bool sentence;
  final TextAlign? textAlign;
  final int? maxLines;

  @override
  Widget build(BuildContext context) => FbLiveBuilder(
    every: every,
    builder: (context) {
      final format = context.format;
      final words = text(context, format);
      return Text(
        sentence ? format.sentence(words) : words,
        style: (style ?? context.type.caption).tabular,
        textAlign: textAlign,
        maxLines: maxLines,
        overflow: maxLines == null ? null : TextOverflow.ellipsis,
        semanticsLabel: spoken?.call(context, format),
      );
    },
  );
}
