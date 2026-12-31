import 'package:fambrella/features/chat/chat_module.dart';
import 'package:fambrella/features/chat/ui/chat_screen.dart';
import 'package:flutter/material.dart';

import '../../domain/chat/chat_samples.dart';

/// The names in the list, from the top to the bottom.
List<String> _names(WidgetTester tester) {
  final places = [
    for (final name in [
      'Yılmaz ailesi',
      'Mehmet',
      'Zeynep',
      'Can',
      'Nermin',
      'Kemal',
    ])
      if (find.text(name).evaluate().isNotEmpty)
        (name, tester.getTopLeft(find.text(name).first).dy),
  ]..sort((a, b) => a.$2.compareTo(b.$2));
  return [for (final (name, _) in places) name];
}

/// Opens "Bildir" for the message of Mehmet in the family.
Future<void> _report(WidgetTester tester, TestApp app) async {
  teachChat(app);
  await app.open(tester, path: Links.chat(familyId));
  await tester.settle();
  await tester.longPress(find.text('Tatlı benden', findRichText: true));
  await tester.settle();
  await tester.tap(find.text(app.l10n.chatReport));
  await tester.settle();
}

Future<void> _choose(WidgetTester tester, String reason) async {
  await tester.tap(find.text(reason));
  await tester.settle();
}

/// The button at the bottom of the sheet, not the title or the reason.
Finder _button(String label) => find.widgetWithText(FbButton, label);

void main() {
  testApp('a recording is as long in the list as in the conversation', (
    tester,
    app,
  ) async {
    final voice = {
      ...messageJson('v', from: 'mehmet', at: at(9, 12), voiceSeconds: 9),
      'voice': {
        'mediaId': 'v',
        'ms': 9400,
        'wave': [3, 40, 100],
      },
    };
    teachChat(
      app,
      messages: {
        familyId: [voice],
      },
      conversations: [conversationJson(familyId, last: voice)],
    );
    await app.open(tester, path: Links.messages);
    await tester.settle();
    expect(find.textContaining('0:09'), findsOne);
    app.router.push(Links.chat(familyId)).ignore();
    await tester.settle();
    expect(find.text('0:09').hitTestable(), findsOne);
    expect(find.textContaining('0:10'), findsNothing);
  });

  testApp('everybody has a row from the first day, the newest on top', (
    tester,
    app,
  ) async {
    teachChat(app);
    await app.open(tester, path: Links.messages);
    await tester.settle();
    expect(_names(tester), [
      'Yılmaz ailesi',
      'Zeynep',
      'Mehmet',
      'Can',
      'Nermin',
      'Kemal',
    ]);
    expect(find.text('Sen: Kestaneyi unutma'), findsOne);
    expect(find.text('Dün'), findsOne);
    expect(find.text('Pzt'), findsOne);

    arrive(
      app,
      messageJson(
        'k1',
        to: withAyse('nermin'),
        from: 'nermin',
        at: at(9, 41),
        body: 'Ekmek al',
      ),
    );
    await tester.settle();
    expect(_names(tester).take(3), ['Yılmaz ailesi', 'Nermin', 'Zeynep']);
    expect(find.text('Ekmek al'), findsOne);
  });

  testApp(
    'a day of this week has its name in Arabic, too, not one letter',
    (tester, app) async {
      teachChat(app);
      await app.open(tester, path: Links.messages);
      await tester.settle();
      expect(find.text('الاثنين'), findsOne);
    },
    look: Look.ar,
  );

  testApp('a family that has never written has all its rows', (
    tester,
    app,
  ) async {
    teachChat(app, conversations: const []);
    await app.open(tester, path: Links.messages);
    await tester.settle();
    expect(_names(tester), hasLength(6));
    await tester.tap(find.text('Kemal'));
    await tester.settle();
    expect(app.path, Links.chat(withAyse('kemal')));
    expect(find.byType(TextField), findsOne);
  });

  testApp('whoever is alone so far learns that others will not see it', (
    tester,
    app,
  ) async {
    teachChat(app, conversations: const [], messages: const {familyId: []});
    app.server.answer('GET $familyPath', familyJson(who: ['ayse']));
    await app.open(tester, path: Links.messages);
    await tester.settle();
    expect(_names(tester), ['Yılmaz ailesi']);
    await tester.tap(find.text('Yılmaz ailesi'));
    await tester.settle();
    expect(find.text(app.l10n.chatAlone), findsOne);
    expect(find.text(app.l10n.chatAloneHint), findsOne);
    expect(find.text(app.l10n.chatFirst), findsNothing);
  });

  testApp('the number of the tab goes with what was read', (tester, app) async {
    teachChat(
      app,
      messages: {
        withAyse('zeynep'): [
          for (final message in ChatSamples(app.look.language).zeynep)
            {...message, 'readBy': const <String>[]},
        ],
      },
    );
    await app.open(tester, path: Links.messages);
    await tester.settle();
    app.container.listen(unreadProvider, (_, _) {});
    expect(app.read(unreadProvider), 3);
    await tester.tap(find.text('Zeynep'));
    await tester.settle();
    await tester.pump(const Duration(seconds: 1));
    expect(app.read(unreadProvider), 1);

    // Read on the tablet.
    app.server.emit('chat.status', {
      'conversationId': familyId,
      'memberId': 'ayse',
      'deliveredUpTo': at(9, 41),
      'readUpTo': at(9, 41),
    });
    await tester.settle();
    expect(app.read(unreadProvider), 0);
  });

  testApp('muted: it comes quietly, and the tab says nothing', (
    tester,
    app,
  ) async {
    teachChat(app);
    await app.open(tester, path: Links.messages);
    await tester.settle();
    app.router.push(Links.chat(familyId)).ignore();
    await tester.settle();
    await tester.tap(find.text('Yılmaz ailesi').first);
    await tester.settle();
    await tester.tap(find.text(app.l10n.chatNotifications));
    await tester.settle();
    expect(app.server.called('PATCH ${conversation(familyId)}').single.body, {
      'muted': true,
    });
  });

  testApp('without internet the list is there and says from when it is', (
    tester,
    app,
  ) async {
    teachChat(app);
    await app.open(tester, path: Links.messages);
    await tester.settle();
    app.setOnline(false);
    await tester.pump(const Duration(minutes: 5));
    app.container.invalidate(conversationsProvider);
    await tester.settle();
    expect(find.text('Sen: Kestaneyi unutma'), findsOne);
    expect(find.byType(FbOfflineNote), findsOne);
  });

  testApp('a report goes to us, and the family sees nothing', (
    tester,
    app,
  ) async {
    await _report(tester, app);
    expect(find.text(app.l10n.chatReportPromise), findsOne);
    expect(
      tester.widget<FbButton>(_button(app.l10n.chatReport)).onPressed,
      isNull,
      reason: 'nothing is chosen beforehand',
    );
    await _choose(tester, app.l10n.chatReasonHarassment);
    await tester.tap(_button(app.l10n.chatReport));
    await tester.settle();
    final report =
        app.server.called('POST $familyPath/reports').single.body! as Json;
    expect(report..remove('id'), {
      'kind': 'message',
      'targetId': 'f4',
      'reason': 'harassment',
    });
    expect(find.text(app.l10n.chatReportThanks), findsOne);
    expect(find.text('Tatlı benden', findRichText: true), findsOne);
  });

  testApp('something else needs a few words', (tester, app) async {
    await _report(tester, app);
    await _choose(tester, app.l10n.chatReasonOther);
    FbButton button() => tester.widget<FbButton>(_button(app.l10n.chatReport));
    expect(button().onPressed, isNull);
    await tester.enterText(find.byType(TextField).last, '  Bana ait değil  ');
    await tester.pump();
    expect(button().onPressed, isNotNull);
    await tester.tap(_button(app.l10n.chatReport));
    await tester.settle();
    final report =
        app.server.called('POST $familyPath/reports').single.body! as Json;
    expect((report['reason'], report['note']), ('other', 'Bana ait değil'));
  });

  testApp('somebody is in danger: first help, then the report', (
    tester,
    app,
  ) async {
    await _report(tester, app);
    await _choose(tester, app.l10n.chatReasonDanger);
    expect(find.text(app.l10n.chatDangerTitle), findsOne);
    expect(app.server.called('POST $familyPath/reports'), isEmpty);
    await tester.tap(find.byType(FbButton).first);
    await tester.pump();
    expect(app.phone.alert.calls, contains('dialEmergency'));

    // Back leads to the question again, not out of it.
    await tester.binding.handlePopRoute();
    await tester.settle();
    expect(find.text(app.l10n.chatReportMessage), findsOne);
    await _choose(tester, app.l10n.chatReasonDanger);
    await tester.tap(_button(app.l10n.chatDangerGoOn));
    await tester.settle();
    final report =
        app.server.called('POST $familyPath/reports').single.body! as Json;
    expect(report['reason'], 'danger');
  });

  testApp('a report that does not get through stays open and says so', (
    tester,
    app,
  ) async {
    await _report(tester, app);
    app.setOnline(false);
    await _choose(tester, app.l10n.chatReasonSexual);
    await tester.tap(_button(app.l10n.chatReport));
    await tester.settle();
    expect(find.text(app.l10n.chatReportThanks), findsNothing);
    expect(find.text(app.l10n.chatReportMessage), findsOne);
    app.setOnline(true);
    await tester.tap(_button(app.l10n.chatReport));
    await tester.settle();
    final ids = {
      for (final call in app.server.called('POST $familyPath/reports'))
        (call.body! as Json)['id'],
    };
    expect(ids, hasLength(1), reason: 'the same report, not a second one');
    expect(find.text(app.l10n.chatReportThanks), findsOne);
  });

  testApp('the page of a person: message, report, block', (tester, app) async {
    teachChat(app);
    await app.open(tester, path: Links.messages);
    await tester.settle();
    final screen =
        tester.element(find.byType(ChatScreen)) as ConsumerStatefulElement;
    final kemal = app.read(memberProvider('kemal'))!;
    final [message, report, block] = chatModule.personActions;
    expect(message.label(app.l10n), 'Mesaj');
    expect(block.value?.call(screen, screen, kemal), isNull);

    report.onPressed(screen, screen, kemal);
    await tester.settle();
    expect(find.text(app.l10n.chatReportPerson), findsOne);
    await _choose(tester, app.l10n.chatReasonChild);
    await tester.tap(_button(app.l10n.chatReport));
    await tester.settle();
    final sent =
        app.server.called('POST $familyPath/reports').single.body! as Json;
    expect((sent['kind'], sent['targetId']), ('member', 'kemal'));

    block.onPressed(screen, screen, kemal);
    await tester.settle();
    expect(find.text(app.l10n.chatBlockBody), findsOne);
    await tester.tap(_button(app.l10n.chatBlock));
    await tester.settle();
    expect(
      app.server.called('PATCH ${conversation(withAyse('kemal'))}').single.body,
      {'blocked': true},
    );

    message.onPressed(screen, screen, kemal);
    await tester.settle();
    expect(app.path, Links.chat(withAyse('kemal')));
  });

  testApp('quick replies are changed, sorted, added and taken away', (
    tester,
    app,
  ) async {
    teachChat(app);
    await app.open(tester, path: '/quick-replies');
    await tester.settle();
    List<Object?> saved() =>
        (app.server.called('PUT $familyPath/quick-replies').last.body!
                as Json)['items']
            as List;

    await tester.tap(find.text(app.l10n.chatQuickAdd));
    await tester.settle();
    await tester.enterText(find.byType(TextField), 'Eve vardım');
    await tester.pump();
    await tester.tap(_button(app.l10n.coreSave));
    await tester.settle();
    expect(saved().last, 'Eve vardım');

    await tester.tap(find.text('Tamam'));
    await tester.settle();
    await tester.tap(_button(app.l10n.coreDelete));
    await tester.settle();
    expect(saved(), isNot(contains('Tamam')));

    // The last one goes to the top.
    final finger = await holdDown(
      tester,
      find.byIcon(FbIcons.dotsSixVertical).at(1),
      const Duration(milliseconds: 100),
    );
    await finger.moveBy(const Offset(0, -40));
    await tester.pump(const Duration(milliseconds: 100));
    await finger.moveBy(const Offset(0, -40));
    await tester.pump(const Duration(milliseconds: 100));
    await finger.up();
    await tester.settle();
    expect(saved().take(2), ['Geldim', 'Yoldayım']);
  });
}
