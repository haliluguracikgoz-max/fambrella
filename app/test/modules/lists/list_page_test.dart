import 'dart:async';
import 'dart:typed_data';

import 'package:clock/clock.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

import '../../features/lists/list_samples.dart';
import '../../support/app.dart';
import '../../support/fonts.dart';
import '../../support/spoken.dart';

/// The page with a list that nobody else has, as behind a silent SOS: the changes go
/// nowhere.
class _PageInMemory extends StatefulWidget {
  const _PageInMemory(this.list, {this.onTitleHeld});

  final FamilyList list;
  final VoidCallback? onTitleHeld;

  @override
  State<_PageInMemory> createState() => _PageInMemoryState();
}

class _PageInMemoryState extends State<_PageInMemory> {
  late var _list = widget.list;
  late final _writer = ListWriter(
    (write) async => setState(() => _list = [_list].after(write).single),
  );

  @override
  Widget build(BuildContext context) => ListPage(
    list: AsyncData(Cached(_list, at: clock.now())),
    writer: _writer,
    onRefresh: () async {},
    onTitleHeld: widget.onTitleHeld,
  );
}

/// What can be seen and heard after a [step].
typedef _Look = ({String step, Uint8List picture, String spoken});

void main() {
  setUpAll(loadAppFonts);

  Json market() => listJson('market', 'shopping', 'Market', [
    itemJson('tomatoes', 'Domates', position: 1, amount: '1 kg'),
    itemJson('cheese', 'Beyaz peynir', position: 2, amount: '500 g'),
    itemJson('tea', 'Çay', position: 3, who: 'mehmet'),
    itemJson('bread', 'Ekmek', position: 4, doneAgo: const Duration(hours: 1)),
  ]);

  Future<void> wait(WidgetTester tester) async {
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
  }

  void push(TestApp app, Widget page) => unawaited(
    app.router.routerDelegate.navigatorKey.currentState!.push(
      MaterialPageRoute<void>(builder: (_) => page),
    ),
  );

  /// Does with the page whatever one does with a list.
  Future<List<_Look>> goShopping(
    WidgetTester tester,
    TestApp app,
    GlobalKey screen,
  ) async {
    final looks = <_Look>[];
    Future<void> then(String step, [Future<void> Function()? act]) async {
      await act?.call();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      final boundary =
          screen.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final picture = await tester.runAsync(
        () async => (await boundary.toImage()).toByteData(),
      );
      looks.add((
        step: step,
        picture: picture!.buffer.asUint8List(),
        spoken: spokenBy(tester),
      ));
    }

    Future<void> tapText(String text) => tester.tap(find.text(text).last);
    final l10n = app.l10n;
    await wait(tester);
    await then('open');
    await then('tap the field', () => tester.tap(find.byType(TextField)));
    await then('type', () async {
      await tester.enterText(find.byType(TextField), '2 kg elma');
    });
    await then('enter', () async {
      await tester.testTextInput.receiveAction(TextInputAction.next);
    });
    await then('write what is in the basket', () async {
      await tester.enterText(find.byType(TextField), 'ekmek');
      await tester.testTextInput.receiveAction(TextInputAction.next);
    });
    await then('tick', () => tester.tap(findLine('tomatoes')));
    await then('it has sunk', () => wait(tester));
    await then('hold a line', () => tester.longPress(findLine('tea')));
    await then('take it off', () => tapText(l10n.listsRemove));
    await then('undo', () => tapText(l10n.listsUndo));
    await then('menu', () => tester.tap(find.bySemanticsLabel(l10n.coreMore)));
    await then('empty the basket', () => tapText(l10n.listsEmptyBasket));
    await then('menu again', () async {
      await wait(tester);
      await tester.tap(find.bySemanticsLabel(l10n.coreMore));
    });
    await then('a new name', () => tapText(l10n.listsRename));
    await then('saved', () async {
      await tester.enterText(find.byType(TextField).last, 'Pazar');
      await tester.pump();
      await tapText(l10n.coreSave);
    });
    await then('pull down', () async {
      await wait(tester);
      await tester.fling(findLine('tea'), const Offset(0, 300), 1000);
    });
    await wait(tester);
    return looks;
  }

  testApp('nobody can tell a list that goes nowhere from one of the family', (
    tester,
    app,
  ) async {
    final screen = GlobalKey();
    teachLists(app, lists: [market()]);
    await app.open(
      tester,
      path: Links.list('market'),
      wrap: (app) => RepaintBoundary(key: screen, child: app),
    );
    final real = await goShopping(tester, app, screen);

    app.router.pop();
    // Until the last message has gone.
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
    push(
      app,
      _PageInMemory(
        FamilyList.fromJson(market()),
        onTitleHeld: () => fail('Nobody has held it'),
      ),
    );
    final cover = await goShopping(tester, app, screen);

    for (final (i, look) in real.indexed) {
      expect(cover[i].spoken, look.spoken, reason: look.step);
      expect(cover[i].picture, look.picture, reason: look.step);
    }
    // Something really happened: hardly any step looks like the one before.
    expect({for (final look in real) look.spoken}.length, greaterThan(12));
  });

  testApp('its name can be held, and only who knows it finds out', (
    tester,
    app,
  ) async {
    var held = 0;
    await app.open(tester);
    push(
      app,
      _PageInMemory(FamilyList.fromJson(market()), onTitleHeld: () => held++),
    );
    await wait(tester);
    final title = find.text('Market').last;
    await tester.tap(title);
    await tester.longPress(title);
    await wait(tester);
    expect(held, 0);

    final finger = await holdDown(tester, title, const Duration(seconds: 3));
    expect(held, 1);
    await finger.up();
  });
}
