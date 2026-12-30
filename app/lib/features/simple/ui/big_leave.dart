import 'dart:async';

import 'package:fambrella/features/simple/data/big_mode.dart';
import 'package:fambrella/features/simple/ui/big_notice.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Asks before the big buttons go away, so that nobody lands outside by accident.
Future<void> askToLeave(BuildContext context) => Navigator.of(context).push(
  MaterialPageRoute(
    fullscreenDialog: true,
    builder: (context) {
      final l10n = context.l10n;
      return _Choice(
        title: l10n.simpleLeaveAsk,
        line: l10n.simpleLeaveLine,
        first: l10n.simpleLeaveNo,
        onFirst: (_) async => Navigator.of(context).pop(),
        second: l10n.simpleLeaveYes,
        onSecond: (ref) => _switch(ref, isOn: false),
      );
    },
  ),
);

/// The first page after somebody has switched the big buttons on, perhaps from another
/// phone.
class BigIntro extends StatelessWidget {
  const BigIntro({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return _Choice(
      above: const BigPreview(),
      title: l10n.simpleIntroTitle,
      line: l10n.simpleIntroLine,
      first: l10n.simpleIntroStart,
      onFirst: (ref) async => ref.read(introProvider.notifier).done(),
      second: l10n.simpleIntroBack,
      onSecond: (ref) => _switch(ref, isOn: false),
    );
  }
}

/// Offers the big buttons to somebody who has just joined as an elder. Going back means
/// "Şimdi değil".
class BigSuggestion extends ConsumerWidget {
  const BigSuggestion({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final suggestion = ref.read(suggestionProvider.notifier);

    Future<void> accept(WidgetRef ref) async {
      // They have just read what it is.
      final intro = ref.read(introProvider.notifier)..done();
      try {
        await _switch(ref, isOn: true);
      } on ApiError {
        intro.again();
        rethrow;
      }
      suggestion.answered();
    }

    return PopScope(
      onPopInvokedWithResult: (hasPopped, _) {
        if (hasPopped) suggestion.answered();
      },
      child: _Choice(
        above: const BigPreview(),
        title: l10n.simpleSuggestTitle,
        line: l10n.simpleSuggestLine,
        first: l10n.simpleSuggestYes,
        onFirst: accept,
        second: l10n.simpleSuggestNo,
        onSecond: (_) async => Navigator.of(context).pop(),
      ),
    );
  }
}

Future<void> _switch(WidgetRef ref, {required bool isOn}) async {
  final me = ref.read(meProvider);
  if (me != null) await setBigButtons(ref, me, isOn: isOn);
}

typedef _Action = Future<void> Function(WidgetRef ref);

/// Two large answers, the first one filled. What needs the internet and does not get it
/// says so in place of [line].
class _Choice extends ConsumerStatefulWidget {
  const _Choice({
    required this.title,
    required this.line,
    required this.first,
    required this.onFirst,
    required this.second,
    required this.onSecond,
    this.above,
  });

  final Widget? above;
  final String title;
  final String line;
  final String first;
  final _Action onFirst;
  final String second;
  final _Action onSecond;

  @override
  ConsumerState<_Choice> createState() => _ChoiceState();
}

class _ChoiceState extends ConsumerState<_Choice> {
  /// The label of the answer that is on its way.
  String? _busy;
  String? _problem;

  Future<void> _answer(String label, _Action action) async {
    if (_busy != null) return;
    setState(() {
      _busy = label;
      _problem = null;
    });
    try {
      await action(ref);
    } on ApiError catch (e) {
      if (mounted) setState(() => _problem = e.text(context.l10n));
    }
    if (mounted) setState(() => _busy = null);
  }

  @override
  Widget build(BuildContext context) => BigNotice(
    above: widget.above,
    title: widget.title,
    line: _problem ?? widget.line,
    actions: [
      FbButton(
        widget.first,
        tall: true,
        busy: _busy == widget.first,
        onPressed: () => unawaited(_answer(widget.first, widget.onFirst)),
      ),
      FbButton.outline(
        widget.second,
        tall: true,
        busy: _busy == widget.second,
        onPressed: () => unawaited(_answer(widget.second, widget.onSecond)),
      ),
    ],
  );
}
