import 'package:fambrella/features/simple/ui/big_page.dart';
import 'package:fambrella/features/simple/ui/big_scroll.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One thing on a page of its own: a question, or what has just happened. A few large
/// words in the middle, the answers below.
class BigNotice extends StatelessWidget {
  const BigNotice({
    required this.title,
    required this.actions,
    this.line,
    this.above,
    super.key,
  });

  final String title;
  final String? line;

  /// A picture, which gives way to large text. Nobody needs to hear of it.
  final Widget? above;

  /// `FbButton`s with `tall: true`, the harmless one first.
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.colors.ground,
    body: SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: Padding(
              padding: const EdgeInsets.all(FbSpace.margin),
              child: Center(
                child: BigScroll(
                  child: Column(
                    children: [
                      if (above case final above? when context.textScale < 1.5)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 28),
                          child: ExcludeSemantics(child: above),
                        ),
                      FbTitle(title, centered: true),
                      if (line case final line?)
                        Padding(
                          padding: const EdgeInsets.only(top: FbSpace.x2),
                          child: FbWholeWords(
                            balanced: true,
                            child: Text(
                              line,
                              textAlign: TextAlign.center,
                              style: context.type.heading
                                  .copyWith(fontWeight: FontWeight.w400)
                                  .tinted(context.colors.inkSoft),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          BigActions(actions, about: title),
        ],
      ),
    ),
  );
}

/// It has worked, and somebody has it.
class BigTick extends StatelessWidget {
  const BigTick({super.key});

  @override
  Widget build(BuildContext context) => _Disc(
    color: context.colors.safeSoft,
    icon: FbIcons.check,
    ink: context.colors.safe,
  );
}

/// Not what the green tick says: it goes later, was not taken, or is not allowed yet.
/// Whoever does not read sees the difference.
class BigNoted extends StatelessWidget {
  const BigNoted(this.icon, {super.key});

  final IconData icon;

  @override
  Widget build(BuildContext context) => _Disc(
    color: context.colors.line,
    icon: icon,
    ink: context.colors.inkSoft,
  );
}

class _Disc extends StatelessWidget {
  const _Disc({required this.color, required this.icon, required this.ink});

  final Color color;
  final IconData icon;
  final Color ink;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(color: color, shape: BoxShape.circle),
    child: Padding(
      padding: const EdgeInsets.all(FbSpace.x6),
      child: Icon(icon, size: 64, color: ink),
    ),
  );
}

/// What the big buttons look like, small enough for a page that speaks about them.
class BigPreview extends StatelessWidget {
  const BigPreview({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    Widget tile(IconData icon, Color fill, Color ink) => Expanded(
      child: Container(
        decoration: BoxDecoration(
          color: fill,
          borderRadius: const BorderRadius.all(Radius.circular(9)),
        ),
        alignment: AlignmentDirectional.centerStart,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Icon(icon, size: 18, color: ink),
      ),
    );
    return Container(
      width: 128,
      height: 196,
      padding: const EdgeInsets.fromLTRB(9, 18, 9, 12),
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: FbRadius.cardAll,
        border: Border.all(color: c.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 6,
        children: [
          tile(FbIcons.check, c.action, c.onAction),
          tile(FbIcons.phone, c.ground, c.ink),
          tile(FbIcons.chatCircle, c.ground, c.ink),
          tile(FbIcons.siren, c.sos, c.onSos),
        ],
      ),
    );
  }
}
