import 'package:fambrella/features/protection/data/settings.dart';
import 'package:fambrella/features/protection/ui/setting_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Something that is missing. The [isFirst] one is mended by the button of the page, the
/// others are opened by a tap.
class FaultRow extends StatelessWidget {
  const FaultRow(
    this.fault, {
    required this.isFirst,
    this.hint,
    this.onTap,
    super.key,
  });

  final Fault fault;
  final bool isFirst;

  /// One more line: where to find the switch on the screen that opens.
  final String? hint;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final type = context.type;
    return MergeSemantics(
      child: Semantics(
        button: onTap != null,
        child: FbTap(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 20),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: FbSpace.x4,
              children: [
                _OnLine(
                  style: isFirst ? type.heading : type.body,
                  child: Icon(
                    FbIcons.warningCircle,
                    color: fault.isWorst ? c.sos : c.warn,
                  ),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        fault.title,
                        style: isFirst ? type.heading : type.body,
                      ),
                      if (fault.because case final because?)
                        Text(
                          because,
                          style: type.body.copyWith(color: c.inkSoft),
                        ),
                      if (hint case final hint?)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text(hint, style: type.body),
                        ),
                    ],
                  ),
                ),
                if (!isFirst && onTap != null)
                  _OnLine(
                    style: type.body,
                    width: 16,
                    child: Icon(FbIcons.caretRight, size: 16, color: c.inkSoft),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// A fault that has just been put right: it gets its tick, and then makes room.
class SolvedRow extends StatelessWidget {
  const SolvedRow(this.fault, {required this.onGone, super.key});

  final Fault fault;
  final VoidCallback onGone;

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder(
    tween: Tween<double>(begin: 0, end: 1),
    duration: const Duration(milliseconds: 1200),
    onEnd: onGone,
    builder: (context, value, child) => ClipRect(
      child: Align(
        alignment: Alignment.topCenter,
        heightFactor: context.reduceMotion
            ? 1
            : 1 -
                  const Interval(
                    0.75,
                    1,
                    curve: FbMotion.ease,
                  ).transform(value),
        child: child,
      ),
    ),
    child: Semantics(
      liveRegion: true,
      child: QuietRow(fineWords(fault.setting, context.l10n)),
    ),
  );
}

/// What is in order, or can wait: small, soft, at the lower end of the page.
class QuietRow extends StatelessWidget {
  const QuietRow(
    this.words, {
    this.icon = FbIcons.check,
    this.iconSize = 20,
    this.end,
    this.trailing,
    this.onTap,
    this.isExpanded,
    super.key,
  });

  final String words;

  /// Null keeps its place free.
  final IconData? icon;
  final double iconSize;

  /// A value or faces. Below the words when one line is too short for both.
  final Widget? end;

  /// A small sign that stays on the line.
  final Widget? trailing;
  final VoidCallback? onTap;

  /// Whether what it folds out is to be seen.
  final bool? isExpanded;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return MergeSemantics(
      child: Semantics(
        button: onTap != null,
        expanded: isExpanded,
        child: FbTap(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: FbSize.touch),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 20),
              child: Row(
                spacing: FbSpace.x4,
                children: [
                  SizedBox(
                    width: FbSize.icon,
                    child: icon == null
                        ? null
                        : Icon(icon, size: iconSize, color: c.inkSoft),
                  ),
                  Expanded(
                    child: FbBeside(
                      words: FbWholeWords(
                        child: Text(
                          words,
                          style: context.type.body.tinted(c.inkSoft),
                        ),
                      ),
                      end: end,
                    ),
                  ),
                  ?trailing,
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// "Diğer 6 ayar tamam". Folds out to say which.
class FineSettings extends StatefulWidget {
  const FineSettings(this.settings, {this.ofOther = false, super.key});

  final PhoneSettings settings;
  final bool ofOther;

  @override
  State<FineSettings> createState() => _FineSettingsState();
}

class _FineSettingsState extends State<FineSettings> {
  bool _isOpen = false;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final fine = widget.settings.fine;
    if (fine.isEmpty) return const SizedBox.shrink();
    return AnimatedSize(
      duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
      curve: FbMotion.ease,
      alignment: Alignment.topCenter,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          QuietRow(
            widget.settings.isReady
                ? l10n.protectionAllFine
                : l10n.protectionOthersFine(n: fine.length),
            isExpanded: _isOpen,
            onTap: () => setState(() => _isOpen = !_isOpen),
            trailing: AnimatedRotation(
              turns: _isOpen ? 0.5 : 0,
              duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
              child: Icon(
                FbIcons.caretDown,
                size: 16,
                color: context.colors.inkSoft,
              ),
            ),
          ),
          if (_isOpen)
            for (final setting in fine)
              QuietRow(
                fineWords(setting, l10n, ofOther: widget.ofOther),
                icon: null,
              ),
        ],
      ),
    );
  }
}

/// Stays with the first line of words that may take several.
class _OnLine extends StatelessWidget {
  const _OnLine({
    required this.style,
    required this.child,
    this.width = FbSize.icon,
  });

  final TextStyle style;
  final double width;
  final Widget child;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: width,
    height:
        MediaQuery.textScalerOf(context).scale(style.fontSize!) * style.height!,
    child: OverflowBox(
      minHeight: 0,
      maxHeight: FbSize.icon,
      child: Center(child: child),
    ),
  );
}
