import 'package:fambrella/domain/health/health.dart';
import 'package:fambrella/features/health/ui/health_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The white sheet the card stands on. It scrolls with the page and goes down to the
/// lower edge of the phone, however little there is on it.
class CardPaper extends StatelessWidget {
  const CardPaper({required this.children, super.key});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return CustomPaint(
      painter: _PaperPainter(color: c.card, line: c.line),
      child: Padding(
        padding: const EdgeInsets.only(top: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: children,
        ),
      ),
    );
  }
}

class _PaperPainter extends CustomPainter {
  const _PaperPainter({required this.color, required this.line});

  final Color color;
  final Color line;

  /// Only the page itself cuts it off.
  static const _further = 4000.0;

  @override
  void paint(Canvas canvas, Size size) {
    final paper = FbRadius.sheetTop.toRRect(
      Offset.zero & Size(size.width, size.height + _further),
    );
    canvas
      ..drawRRect(paper.inflate(FbSize.hairline), Paint()..color = line)
      ..drawRRect(paper, Paint()..color = color);
  }

  @override
  bool shouldRepaint(_PaperPainter old) =>
      color != old.color || line != old.line;
}

/// Whose card it is, how old they are, and at the other end the blood group, because it
/// is looked for first. In large text and behind a long name it stands below.
class CardHead extends StatelessWidget {
  const CardHead(
    this.person, {
    this.birthDate,
    this.bloodType,
    this.onBirth,
    this.onBlood,
    super.key,
  });

  final Member person;
  final DateTime? birthDate;
  final String? bloodType;

  /// Null for those who only read it.
  final VoidCallback? onBirth;
  final VoidCallback? onBlood;

  @override
  Widget build(BuildContext context) {
    final t = context.type;
    final format = context.format;
    final born = birthDate;
    final blood = bloodType;
    return Padding(
      padding: FbSpace.page.copyWith(bottom: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          MemberAvatar(person, showState: false),
          const SizedBox(width: 12),
          Expanded(
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 12,
              children: [
                FbTap(
                  onTap: born == null ? null : onBirth,
                  child: ConstrainedBox(
                    // One line stands beside the middle of the face.
                    constraints: const BoxConstraints(minHeight: 44),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        FbWholeWords(
                          child: Text(
                            format.isolate(person.name),
                            style: t.heading,
                          ),
                        ),
                        if (born != null)
                          Text(
                            context.l10n.healthYears(
                              n: ageOn(format.now, born: born),
                            ),
                            style: t.caption.tabular.tinted(
                              context.colors.inkSoft,
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
                if (blood != null)
                  FbTap(
                    onTap: onBlood,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Text(
                        format.bloodGroup(blood),
                        semanticsLabel:
                            '${context.l10n.healthBlood}: '
                            '${format.bloodGroup(blood)}',
                        style: t.title,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// One line of the card: what it is in small, what is true in large.
class CardFact extends StatelessWidget {
  const CardFact(this.label, this.value, {this.onTap, super.key});

  final String label;
  final String value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.type;
    return FbTap(
      onTap: onTap,
      child: Padding(
        padding: FbSpace.page.copyWith(top: 10, bottom: 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: t.caption.tinted(context.colors.inkSoft)),
            FbWholeWords(child: Text(value, style: t.heading)),
          ],
        ),
      ),
    );
  }
}

/// A line that is still empty. Nobody but those who may fill it sees it.
class CardGap extends StatelessWidget {
  const CardGap(this.title, {required this.onTap, super.key});

  final String title;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) =>
      FbRow(title: title, titleColor: context.colors.inkSoft, onTap: onTap);
}

/// A sentence in small print, for example the last one on the page.
class CardNote extends StatelessWidget {
  const CardNote(this.words, {super.key});

  final String words;

  @override
  Widget build(BuildContext context) => Padding(
    padding: FbSpace.page.copyWith(top: 8, bottom: 8),
    child: Text(
      words,
      style: context.type.caption.tinted(context.colors.inkSoft),
    ),
  );
}

/// The card before we know anything about it.
class CardSkeleton extends StatelessWidget {
  const CardSkeleton({super.key});

  @override
  Widget build(BuildContext context) => FbSkeletonPulse(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(20, 14, 20, 32),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              FbSkeleton(width: 164),
              FbSkeleton(width: 50, height: 30, radius: 15),
            ],
          ),
        ),
        CardPaper(
          children: [
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 0, 20, 12),
              child: Row(
                spacing: 12,
                children: [FbSkeleton.circle(44), FbSkeleton(width: 96)],
              ),
            ),
            for (final width in const [128.0, 96.0, 176.0]) ...[
              const FbHairline(indent: FbSpace.margin),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 10,
                  children: [
                    const FbSkeleton(width: 56, height: 11),
                    FbSkeleton(width: width),
                  ],
                ),
              ),
            ],
          ],
        ),
      ],
    ),
  );
}
