import 'package:fambrella/domain/health/health.dart';
import 'package:fambrella/features/health/ui/card_parts.dart';
import 'package:fambrella/features/health/ui/health_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The card as a picture, for a message or for paper: always light, always the same
/// size. On paper nobody can tap, so it has what the page shows only behind a tap: the
/// doses and the telephone numbers. The day it was made stands below, because it does
/// not change any more.
class SharedCard extends StatelessWidget {
  const SharedCard(this.person, this.card, {super.key});

  final Member person;
  final HealthCard card;

  static const _width = 360.0;

  @override
  Widget build(BuildContext context) => MediaQuery.withNoTextScaling(
    child: Theme(
      data: fbTheme(
        brightness: Brightness.light,
        arabic: context.format.language.isRtl,
      ),
      child: SizedBox(
        width: _width,
        child: Builder(builder: _build),
      ),
    ),
  );

  Widget _build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final c = context.colors;
    final t = context.type;
    final medicines = [
      if (card.showsMedicines)
        for (final (:name, :dose) in card.medicines)
          format.things([name, if (dose.isNotEmpty) dose]),
    ];
    final facts = [
      if (card.allergies.isNotEmpty)
        CardFact(
          l10n.healthAllergy(n: card.allergies.length),
          format.things(card.allergies),
        ),
      if (card.conditions.isNotEmpty)
        CardFact(
          l10n.healthCondition(n: card.conditions.length),
          format.things(card.conditions),
        ),
      if (medicines.isNotEmpty)
        CardFact(l10n.healthMedicines, medicines.join('\n')),
      if (card.note case final note?)
        CardFact(l10n.healthNote, format.isolate(note)),
    ];
    final contacts = card.contacts ?? const [];
    const line = FbHairline(indent: FbSpace.margin);
    return ColoredBox(
      color: c.card,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 14),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              spacing: 12,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        l10n.healthTitle,
                        style: t.caption.tinted(c.inkSoft),
                      ),
                      FbWholeWords(
                        child: Text(
                          format.isolate(person.name),
                          style: t.title,
                        ),
                      ),
                      if (card.birthDate case final born?)
                        Text(
                          l10n.healthBornOn(date: format.fullDate(born)),
                          style: t.caption.tinted(c.inkSoft),
                        ),
                    ],
                  ),
                ),
                if (card.bloodType case final type?)
                  Text(format.bloodGroup(type), style: t.display),
              ],
            ),
          ),
          for (final fact in facts) ...[line, fact],
          if (contacts.isNotEmpty) ...[
            line,
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 10, 20, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(l10n.healthCall, style: t.caption.tinted(c.inkSoft)),
                  for (final contact in contacts) _Contact(contact),
                ],
              ),
            ),
          ],
          line,
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 18),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              spacing: 20,
              children: [
                Expanded(
                  child: Text(
                    l10n.healthEnteredBy(date: format.fullDate(format.now)),
                    style: t.caption.tinted(c.inkSoft),
                  ),
                ),
                const FbPicture('wordmark', height: 13),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Name and relation, and the number at the end, where it can be read out.
class _Contact extends StatelessWidget {
  const _Contact(this.contact);

  final CardContact contact;

  @override
  Widget build(BuildContext context) {
    final format = context.format;
    final t = context.type;
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.end,
        spacing: 12,
        children: [
          Text.rich(
            TextSpan(
              text: format.isolate(contact.name),
              style: t.heading,
              children: [
                if (contact.relation case final relation?)
                  TextSpan(
                    text: '  ${format.isolate(relation)}',
                    style: t.caption.tinted(context.colors.inkSoft),
                  ),
              ],
            ),
          ),
          Text(
            format.isolate('${PhoneNumber.parse(contact.phone)}'),
            style: t.heading.tabular,
          ),
        ],
      ),
    );
  }
}
