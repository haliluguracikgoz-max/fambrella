import 'package:clock/clock.dart';
import 'package:fambrella/core/l10n/glue.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

const _name = 'Maximilian-Alexander';
const _title = 'Büyükanneannem';

void main() {
  setUpAll(FbFormat.prepare);

  group('a number', () {
    test('stays with its short word', () {
      expect(glue('5 dk önce'), '5\u00A0dk önce');
      expect(glue('am 30. Dezember'), 'am 30.\u00A0Dezember');
      expect(glue('noch 12 %'), 'noch 12\u00A0%');
      expect(glue('قبل 5 دقائق'), 'قبل 5\u00A0دقائق');
    });

    test('lets a long word go to the next line', () {
      expect(glue('12 Benachrichtigungen'), '12 Benachrichtigungen');
      expect(glue('09:00, 21:00'), '09:00, 21:00');
    });

    test('is recognised in a message with placeholders', () {
      expect(
        glueMessage('{h, plural, other{{h} sa}} {m, plural, other{{m} dk}}', [
          'h',
          'm',
        ]),
        '{h, plural, other{{h}\u00A0sa}} {m, plural, other{{m}\u00A0dk}}',
      );
      expect(
        glueMessage('{names} ve {n} kişi', ['n']),
        '{names} ve {n}\u00A0kişi',
      );
    });

    test('stays with its month on either side', () {
      expect(glueDate('Wednesday, December 30'), 'Wednesday, December\u00A030');
      expect(
        glueDate('miércoles, 30 de diciembre'),
        'miércoles, 30\u00A0de\u00A0diciembre',
      );
      expect(glueDate('30 Ara 2025'), '30\u00A0Ara 2025');
      expect(glueDate('Dec 30, 2026'), 'Dec\u00A030, 2026');
    });

    test('lets a line end behind the weekday', () {
      expect(glueDate('mercredi 30 décembre'), 'mercredi 30\u00A0décembre');
      expect(glueDate('vendredi 1er mai'), 'vendredi 1er\u00A0mai');
      expect(glueDate('Mittwoch 30. Dez.'), 'Mittwoch 30.\u00A0Dez.');
      expect(
        glueDate('quarta-feira 30 de dezembro'),
        'quarta-feira 30\u00A0de\u00A0dezembro',
      );
    });

    test('is one piece in no language as long as a heading', () {
      withClock(Clock.fixed(shotTime), () {
        for (final language in FbLanguage.values) {
          final format = FbFormat(language);
          for (var month = 1; month <= 12; month++) {
            for (var day = 1; day <= 7; day++) {
              final text = format.longDay(DateTime(2027, month, 20 + day));
              final pieces = text.split(' ');
              expect(
                pieces.where((piece) => piece.length > 16),
                isEmpty,
                reason: '${language.code}: $text',
              );
              expect(
                pieces,
                isNot(contains(matches(RegExp(r'^\d{1,2}[.º]?$')))),
              );
            }
          }
        }
      });
    });

    test('is never left alone by the dates and durations of any language', () {
      withClock(Clock.fixed(shotTime), () {
        for (final language in FbLanguage.values) {
          final format = FbFormat(language);
          final texts = [
            for (final n in [1, 2, 3, 11, 45])
              format.duration(Duration(minutes: n)),
            format.duration(const Duration(hours: 2, minutes: 15)),
            format.duration(const Duration(seconds: 45)),
            format.duration(const Duration(days: 3)),
            format.ago(shotTime.subtract(const Duration(minutes: 36))),
            format.ago(shotTime.subtract(const Duration(hours: 5))),
            format.until(shotTime.add(const Duration(minutes: 12))),
            format.distance(350),
            format.distance(1200),
            format.shortDate(DateTime(2026, 1, 6)),
            format.shortDate(DateTime(2025, 1, 6)),
            for (var month = 1; month <= 12; month++)
              format.longDay(DateTime(2026, month, 30 - month)),
          ];
          for (final text in texts) {
            expect(
              RegExp(
                r'\d[.%]? \p{L}{1,10}(?!\p{L})',
                unicode: true,
              ).hasMatch(text),
              isFalse,
              reason: '${language.code}: $text',
            );
          }
        }
      });
    });
  });

  group('a title', () {
    // The bar holds the same words, for later.
    final title = find.descendant(
      of: find.byType(FbTitle),
      matching: find.byType(RichText),
    );

    for (final (name, words) in [
      ('one word', 'Benachrichtigungseinstellungen'),
      ('several words', 'Deine Benachrichtigungseinstellungen für Oma'),
      ('a name', '$_title Nermin seni nasıl görsün?'),
    ]) {
      testWidgets('never breaks a word, $name', (tester) async {
        for (final width in const [360.0, 320.0]) {
          for (final scale in const [1.0, 1.3, 2.0]) {
            await pumpFb(
              tester,
              (context) => FbPage(title: words, body: const SizedBox()),
              look: Look(
                language: FbLanguage.de,
                textScale: scale,
                size: Size(width, 640),
              ),
            );
            final paragraph = tester.renderObject<RenderParagraph>(title);
            expect(
              paragraph.getMinIntrinsicWidth(double.infinity),
              lessThanOrEqualTo(paragraph.size.width + 0.01),
              reason: '$width x$scale',
            );
            final box = tester.getRect(title);
            expect(box.left, 20);
            expect(box.right, lessThanOrEqualTo(width - 20 + 0.01));
          }
        }
      });
    }

    testWidgets('keeps its size when every word fits', (tester) async {
      await pumpFb(
        tester,
        (context) => const FbPage(title: 'Bugün', body: SizedBox()),
      );
      expect(tester.getSize(title).height, 32);
    });

    testWidgets('has lines of about the same length', (tester) async {
      const words = 'Konumun, uygulama kapalıyken de';
      await pumpFb(
        tester,
        (context) => const FbPage(title: words, body: SizedBox()),
      );
      final paragraph = tester.renderObject<RenderParagraph>(title);
      final lines = paragraph.getBoxesForSelection(
        const TextSelection(baseOffset: 0, extentOffset: words.length),
      );
      final widths = {
        for (final line in lines) line.top: line.right - line.left,
      }.values.toList();
      expect(widths, hasLength(2));
      expect(widths.last / widths.first, inInclusiveRange(0.6, 1.7));
    });

    testWidgets('stands at the other margin in Arabic', (tester) async {
      const words = 'موقعك، حتى عندما يكون التطبيق مغلقًا تمامًا';
      await pumpFb(
        tester,
        (context) => const FbPage(title: words, body: SizedBox()),
        look: Look.ar,
      );
      expect(tester.getRect(title).right, closeTo(340, 0.01));
    });

    testWidgets('stands where it reads, also in a box that is too wide', (
      tester,
    ) async {
      for (final (look, text) in [
        (Look.tr, 'Konumun, uygulama kapalıyken de'),
        (Look.ar, 'موقعك، حتى عندما يكون التطبيق مغلقًا تمامًا'),
      ]) {
        for (final align in [TextAlign.start, TextAlign.center]) {
          await pumpFb(
            tester,
            (context) => Scaffold(
              body: SizedBox(
                width: 360,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    FbWholeWords(
                      balanced: true,
                      child: Text(
                        text,
                        style: context.type.title,
                        textAlign: align,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            look: look,
          );
          final box = tester.getRect(find.byType(RichText));
          expect(box.width, lessThan(355), reason: 'it is balanced');
          final isRtl = look.language.isRtl;
          if (align == TextAlign.center) {
            expect(box.center.dx, closeTo(180, 0.01), reason: text);
          } else {
            expect(isRtl ? box.right : box.left, isRtl ? 360 : 0, reason: text);
          }
          // It is touched where it is seen.
          final paragraph = tester.renderObject(find.byType(RichText));
          expect(
            tester.hitTestOnBinding(box.center).path.map((one) => one.target),
            contains(paragraph),
          );
        }
      }
    });

    testWidgets('tells how high it will be', (tester) async {
      await pumpFb(
        tester,
        (context) => const Scaffold(
          body: Center(
            child: SizedBox(
              width: 200,
              child: IntrinsicHeight(
                child: FbTitle('Benachrichtigungseinstellungen und mehr'),
              ),
            ),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
    });
  });

  group('the end of a row', () {
    Widget row(
      BuildContext context, {
      String title = 'Hatırlatma',
      String? subtitle,
      String? value,
      Widget? trailing,
    }) => Scaffold(
      body: Align(
        alignment: Alignment.topCenter,
        child: FbRow(
          title: title,
          subtitle: subtitle,
          value: value,
          trailing: trailing,
          onTap: () {},
        ),
      ),
    );

    testWidgets('stays on the line while there is room', (tester) async {
      await pumpFb(tester, (context) => row(context, value: '10 dk önce'));
      final title = tester.getRect(find.text('Hatırlatma'));
      final value = tester.getRect(find.text('10 dk önce'));
      expect(value.right, 340);
      expect(value.center.dy, closeTo(title.center.dy, 1));
    });

    testWidgets('goes below the words when there is none', (tester) async {
      const title = 'Üsküdar Kuzguncuk Ortaokulu';
      const value = 'Hafta içi her gün, 08:30';
      await pumpFb(
        tester,
        (context) => row(context, title: title, value: value),
      );
      final words = tester.getRect(find.text(title));
      final below = tester.getRect(find.text(value));
      expect(below.left, words.left);
      expect(below.top - words.bottom, 2);
      expectTouchable(tester);
    });

    testWidgets('is the same for faces, but not for a switch', (tester) async {
      final people = [
        for (var i = 0; i < 9; i++)
          (name: 'Ayşe', colorIndex: i % 8, photoUrl: null as String?),
      ];
      const title = 'Üsküdar Kuzguncuk Ortaokulu';
      await pumpFb(
        tester,
        (context) => row(
          context,
          title: title,
          trailing: FbAvatarStack(people: people),
        ),
        look: Look.trLarge,
      );
      expect(
        tester.getRect(find.byType(FbAvatarStack)).top,
        greaterThan(tester.getRect(find.text(title)).bottom),
      );
      expect(tester.getRect(find.byType(FbAvatarStack)).left, 20);

      await pumpFb(
        tester,
        (context) => row(
          context,
          title: '$title ve çevresi',
          trailing: FbSwitch(value: true, onChanged: (_) {}),
        ),
        look: Look.trLarge,
      );
      expect(tester.getRect(find.byType(FbSwitch)).right, 340);
      expect(
        tester.getCenter(find.byType(FbSwitch)).dy,
        closeTo(tester.getCenter(find.text('$title ve çevresi')).dy, 1),
      );
    });
  });

  testWidgets('a button at the end of a row goes below in large text', (
    tester,
  ) async {
    Widget row(BuildContext context) => Scaffold(
      body: Align(
        alignment: Alignment.topCenter,
        child: FbRow(
          title: 'Nermin için tansiyon ilacı',
          trailing: FbButton(
            'Aldım',
            dense: true,
            expand: false,
            onPressed: () {},
          ),
        ),
      ),
    );
    final words = find.text('Nermin için tansiyon ilacı');
    final button = find.byType(FbButton);

    await pumpFb(tester, row);
    expect(tester.getRect(button).right, 340);
    expect(tester.getSize(button).width, 104);
    expect(tester.getCenter(button).dy, tester.getCenter(words).dy);

    await pumpFb(tester, row, look: Look.trLarge);
    expect(tester.getRect(button).left, 20);
    expect(
      tester.getRect(button).top,
      greaterThanOrEqualTo(tester.getRect(words).bottom),
    );
    expectTouchable(tester);
  });

  group('many people', () {
    List<({String name, int colorIndex, String? photoUrl})> family(int count) =>
        [
          for (var i = 0; i < count; i++)
            (name: 'Ayşe', colorIndex: i % 8, photoUrl: null),
        ];

    for (final (count, faces, rest) in [
      (1, 1, null),
      (5, 5, null),
      (6, 4, '+2'),
      (12, 4, '+8'),
    ]) {
      testWidgets('are $faces faces and ${rest ?? 'nothing'} of $count', (
        tester,
      ) async {
        await pumpFb(
          tester,
          (context) => Scaffold(
            body: Center(child: FbAvatarStack(people: family(count))),
          ),
        );
        expect(find.byType(FbAvatar), findsNWidgets(faces));
        expect(find.byType(FbMoreFaces), findsNWidgets(rest == null ? 0 : 1));
        if (rest != null) expect(find.text(rest), findsOneWidget);
        final circles = faces + (rest == null ? 0 : 1);
        expect(
          tester.getSize(find.byType(FbAvatarStack)).width,
          closeTo(28 + 28 * 0.76 * (circles - 1), 0.01),
        );
        for (final face in find.byType(FbAvatar).evaluate()) {
          expect(face.size, const Size.square(28));
        }
      });
    }

    testWidgets('let whoever answers come in front of "+3"', (tester) async {
      Widget arc(Map<String, FbPersonState> states) => Scaffold(
        body: Center(
          child: FbShelter(
            people: [
              for (var i = 1; i <= 11; i++)
                FbShelterPerson(
                  id: 'p$i',
                  name: 'P$i',
                  colorIndex: i % 8,
                  state: states['p$i'] ?? FbPersonState.waiting,
                ),
            ],
            onTap: (_) {},
            onMore: () {},
            child: const SizedBox.square(dimension: 200),
          ),
        ),
      );
      Map<String, Offset> places() => {
        for (final element in find.byType(FbAvatar).evaluate())
          (element.widget as FbAvatar).name: tester.getCenter(
            find.byWidget(element.widget),
          ),
      };

      await pumpFb(tester, (_) => arc({}));
      expect(find.byType(FbAvatar), findsNWidgets(8));
      expect(find.text('+3'), findsOneWidget);
      expectTouchable(tester);
      final before = places();
      expect(before.keys, isNot(contains('P10')));

      await pumpFb(
        tester,
        (_) => arc({
          'p8': FbPersonState.seen,
          'p10': FbPersonState.coming,
          'p2': FbPersonState.reached,
        }),
      );
      await tester.pumpAndSettle();
      final after = places();
      expect(after.keys, containsAll(<String>['P8', 'P10', 'P2']));
      expect(after.keys, isNot(contains('P7')), reason: 'the last pale one');
      for (final name in ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P8']) {
        final moved = (after[name]! - before[name]!).distance;
        expect(moved, lessThan(20), reason: '$name keeps the seat');
      }
      // The larger face has room of its own, so the tick next to it stays whole.
      for (final MapEntry(key: name, value: at) in after.entries) {
        if (name == 'P10') continue;
        expect((after['P10']! - at).distance, greaterThan(48), reason: name);
      }
      final layers = [
        for (final element in find.byType(FbAvatar).evaluate())
          (element.widget as FbAvatar).name,
      ];
      expect(layers.sublist(5), ['P2', 'P8', 'P10'], reason: 'on top');
    });
  });

  group('names in the canopy', () {
    Future<void> open(WidgetTester tester, List<String> names, Look look) =>
        pumpFb(
          tester,
          (context) => Scaffold(
            body: Align(
              alignment: Alignment.topCenter,
              child: FbCanopy(
                people: [
                  for (final (i, name) in names.indexed)
                    FbCanopyPerson(id: '$i', name: name, colorIndex: i),
                ],
                selectedId: '0',
                onSelected: (_) {},
              ),
            ),
          ),
          look: look,
        );

    testWidgets('are whole, else their first word', (tester) async {
      await open(tester, [
        'Ayşe',
        _name,
        '$_title Nermin',
        'Can',
        'Kemal',
      ], Look.tr);
      expect(find.text('Ayşe'), findsOneWidget);
      expect(find.text('Maximilian'), findsOneWidget);
      expect(find.text('$_title Nermin'), findsOneWidget, reason: 'dots');
    });

    testWidgets('are never the same for two people', (tester) async {
      await open(tester, [
        'Ayşe Nur Yıldırım',
        'Ayşe Gül Yıldırım',
        'Can',
        'Kemal',
        'Elif',
      ], Look.tr);
      expect(find.text('Ayşe'), findsNothing);
      expect(find.text('Ayşe Nur Yıldırım'), findsOneWidget);
    });
  });

  group('a picture', () {
    Future<void> open(WidgetTester tester, Look look, {int sentences = 1}) =>
        pumpFb(
          tester,
          (context) => FbPage(
            body: FbPictureAbove(
              'places',
              child: Padding(
                padding: FbSpace.page,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const FbTitle('Uyurken de açık'),
                    Text('Bağlıyken bir bildirim görürsün. ' * sentences),
                  ],
                ),
              ),
            ),
            bottom: FbButton('Devam et', onPressed: () {}),
          ),
          look: look,
        );

    double? sideOf(WidgetTester tester) {
      final size = tester.getSize(find.byType(FbPicture));
      return size.height == 0 ? null : size.height;
    }

    testWidgets('has 200 on a page with room', (tester) async {
      await open(tester, Look.tr);
      expect(sideOf(tester), 200);
      expect(tester.getRect(find.byType(FbPicture)).center.dx, 180);
      final button = tester.getRect(find.byType(FbButton));
      expect(
        tester.getRect(find.textContaining('Bağlıyken')).bottom,
        closeTo(button.top - 12, 0.5),
      );
    });

    testWidgets('shrinks before the words scroll, then goes', (tester) async {
      const small = Size(360, 560);
      var last = 200.0;
      final seen = <double?>[];
      for (var sentences = 2; sentences < 20; sentences++) {
        await open(tester, const Look(size: small), sentences: sentences);
        final side = sideOf(tester);
        seen.add(side);
        final position = tester
            .state<ScrollableState>(find.byType(Scrollable).first)
            .position;
        if (side != null) {
          expect(side, inInclusiveRange(112, last));
          expect(position.maxScrollExtent, 0, reason: '$sentences');
          last = side;
        }
      }
      expect(seen.first, 200);
      expect(seen.where((side) => side != null && side < 200), isNotEmpty);
      expect(seen.last, isNull);
    });
  });

  group('a telephone number', () {
    final phone = PhoneNumber.parse('+905550000001');

    /// How many lines [words] take in a row of 260 with double text.
    Future<int> linesOf(
      WidgetTester tester,
      String Function(FbFormat format) words, {
      bool below = false,
    }) async {
      await pumpFb(
        tester,
        look: Look.trHuge,
        (context) => Center(
          child: SizedBox(
            width: 260,
            child: FbRow(
              title: below ? 'Nurten' : words(context.format),
              subtitle: below ? words(context.format) : null,
            ),
          ),
        ),
      );
      final text = tester.renderObject<RenderParagraph>(
        find.textContaining('+90'),
      );
      return {
        for (final box in text.getBoxesForSelection(
          TextSelection(
            baseOffset: 0,
            extentOffset: text.text.toPlainText().length,
          ),
        ))
          box.top.round(),
      }.length;
    }

    testWidgets('is one word, also in large text', (tester) async {
      expect(await linesOf(tester, (format) => format.phone(phone)), 1);
      expect(
        await linesOf(tester, (format) => format.phone(phone), below: true),
        1,
      );
    });

    testWidgets('goes to the next line as a whole', (tester) async {
      final lines = await linesOf(
        tester,
        (format) => 'Komşu · ${format.phone(phone)}',
        below: true,
      );
      expect(lines, 2);
    });
  });

  group('a small icon stands behind the name', () {
    for (final (look, name, isLeft) in [
      (Look.tr, 'Ayşe', false),
      (Look.tr, 'عائشة', false),
      (Look.ar, 'Ayşe', true),
      (Look.ar, 'عائشة', true),
    ]) {
      testWidgets('$name, ${look.language.name}', (tester) async {
        await pumpFb(
          tester,
          look: look,
          (context) => Center(
            child: Text.rich(
              TextSpan(
                text: context.format.isolate(name),
                children: [fbIconSpan(context, FbIcons.pencilSimple)],
              ),
            ),
          ),
        );
        final text = tester.renderObject<RenderParagraph>(
          find.byType(RichText),
        );
        final words = text.text.toPlainText(includeSemanticsLabels: false);
        double middleOf(int start, int length) => text
            .getBoxesForSelection(
              TextSelection(baseOffset: start, extentOffset: start + length),
            )
            .first
            .toRect()
            .center
            .dx;
        final icon = middleOf(words.length - 1, 1);
        final first = middleOf(words.indexOf(name), name.length);
        expect(icon < first, isLeft, reason: '$icon, $first');
      });
    }
  });
}
