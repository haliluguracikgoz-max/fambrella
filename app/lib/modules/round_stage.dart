import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The picture that the pages of the own SOS and of the siren share: what is true, below
/// it something round with the family above it, and everything else where the thumb is.
/// The round thing keeps its place when one page follows the other.
class RoundStage extends StatelessWidget {
  const RoundStage({
    required this.title,
    required this.line,
    required this.people,
    required this.disc,
    this.room = (5, 3),
    this.note,
    this.onFace,
    this.onMore,
    this.hasBar = false,
    this.onBack,
    this.action,
    this.foot,
    this.buttons = const [],
    super.key,
  });

  final String title;
  final String line;
  final List<FbShelterPerson> people;

  /// Round, [FbShelter.size] in diameter.
  final Widget disc;

  /// How the free room is shared between above and below the picture.
  final (int, int) room;

  /// One sentence below the picture.
  final String? note;
  final ValueChanged<FbShelterPerson>? onFace;

  /// Of a large family the last circle only counts the others.
  final VoidCallback? onMore;

  /// Keeps the place of the bar while there is no way back, so that nothing moves.
  final bool hasBar;

  /// Shows a way back at the top.
  final VoidCallback? onBack;

  /// At the end of the bar.
  final Widget? action;

  /// From edge to edge at the bottom of the page, and part of what scrolls. When it is
  /// tall, the picture moves up.
  final Widget? foot;

  /// Always in reach.
  final List<Widget> buttons;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final (above, below) = room;
    Widget fading(String text, TextStyle style, {bool isNews = false}) =>
        AnimatedSwitcher(
          duration: FbMotion.fast,
          child: Semantics(
            key: ValueKey(text),
            header: isNews,
            liveRegion: isNews,
            child: Text(text, textAlign: TextAlign.center, style: style),
          ),
        );

    final hasBar = this.hasBar || onBack != null;
    final page = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (hasBar)
          SizedBox(
            height: 56,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Row(
                children: [
                  if (onBack != null)
                    FbIconButton(
                      FbIcons.arrowLeft,
                      label: context.l10n.coreBack,
                      onPressed: onBack!,
                    ),
                  const Spacer(),
                  ?action,
                ],
              ),
            ),
          ),
        Padding(
          padding: EdgeInsets.fromLTRB(20, hasBar ? 0 : 28, 20, 24),
          child: Column(
            spacing: 4,
            children: [
              fading(title, t.title, isNews: true),
              fading(line, t.body.tinted(c.inkSoft).tabular),
            ],
          ),
        ),
        Spacer(flex: above),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10),
          child: Center(
            child: FbShelter(
              people: people,
              onTap: onFace,
              onMore: onMore,
              child: disc,
            ),
          ),
        ),
        if (foot == null || note != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(40, 16, 40, 12),
            // The place of two lines is always free, so that nothing jumps when there is
            // something to say.
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: 48 * context.textScale),
              child: fading(note ?? '', t.body),
            ),
          ),
        Spacer(flex: below),
        ?foot,
      ],
    );

    return AnnotatedRegion(
      value: fbSystemBars(context),
      child: Scaffold(
        backgroundColor: c.ground,
        body: SafeArea(
          child: Column(
            children: [
              Expanded(
                child: CustomScrollView(
                  slivers: [
                    SliverFillRemaining(hasScrollBody: false, child: page),
                  ],
                ),
              ),
              if (buttons.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
                  child: Column(spacing: 12, children: buttons),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// What stands in the round thing when it is a button: a sign and a word below it.
class DiscWords extends StatelessWidget {
  const DiscWords(
    this.icon,
    this.text, {
    this.size = 56,
    this.color,
    super.key,
  });

  final IconData icon;
  final String text;

  /// Of the icon.
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final color = this.color ?? context.colors.onAction;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24),
      child: MediaQuery.withClampedTextScaling(
        maxScaleFactor: 1.3,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          spacing: 2,
          children: [
            Icon(icon, size: size, color: color),
            Text(
              text,
              textAlign: TextAlign.center,
              style: context.type.heading.tinted(color),
            ),
          ],
        ),
      ),
    );
  }
}

/// The time since the call for help, in the place where the button was. It is no button
/// any more, so it has lost its fill. The ring breathes, slower than once a second.
class RunningDisc extends StatefulWidget {
  const RunningDisc({required this.since, required this.label, super.key});

  final Duration since;

  /// What is running: "SOS açık".
  final String label;

  @override
  State<RunningDisc> createState() => _RunningDiscState();
}

class _RunningDiscState extends State<RunningDisc>
    with SingleTickerProviderStateMixin {
  late final _breath = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (context.reduceMotion) {
      _breath
        ..stop()
        ..value = 0;
    } else if (!_breath.isAnimating) {
      _breath.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _breath.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final format = context.format;
    // Whole seconds that have passed, never one too many.
    final passed = Duration(seconds: widget.since.inSeconds);
    return Semantics(
      container: true,
      label: widget.label,
      value: format.spokenDuration(passed),
      excludeSemantics: true,
      child: AnimatedBuilder(
        animation: _breath,
        builder: (context, child) => Container(
          width: FbShelter.size,
          height: FbShelter.size,
          padding: const EdgeInsets.symmetric(horizontal: 24),
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: c.sosSoft,
            border: Border.all(
              color: c.sos.withValues(
                alpha: 1 - 0.6 * Curves.easeInOut.transform(_breath.value),
              ),
              width: 4,
            ),
          ),
          child: child,
        ),
        child: MediaQuery.withNoTextScaling(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            spacing: 2,
            children: [
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  format.countdown(passed),
                  style: t.display
                      .copyWith(
                        fontSize: 64,
                        height: 68 / 64,
                        fontWeight: FontWeight.w600,
                        letterSpacing: -1.5,
                      )
                      .tabular
                      .tinted(c.sosText),
                ),
              ),
              Text(widget.label, style: t.label.tinted(c.sosText)),
            ],
          ),
        ),
      ),
    );
  }
}
