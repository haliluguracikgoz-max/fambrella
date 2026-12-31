import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:fambrella/core/media/media_store.dart';
import 'package:fambrella/features/chat/ui/voice_player.dart';
import 'package:fambrella/features/chat/ui/waveform.dart';
import 'package:flutter/material.dart';

import '../../domain/chat/chat_samples.dart';

final _zeynep = withAyse('zeynep');
final _toZeynep = '${conversation(_zeynep)}/messages';

/// The conversation with Zeynep is open and the phone can record and play.
void _testVoice(
  String description,
  Future<void> Function(WidgetTester tester, TestApp app, FakeMicrophone mic)
  body, {
  Look look = Look.tr,
}) => testApp(description, look: look, (tester, app) async {
  usePhoneFolder();
  final mic = FakeMicrophone();
  teachChat(app);
  await app.open(tester, path: Links.chat(_zeynep));
  await tester.settle();
  await body(tester, app, mic);
});

Finder _microphone(TestApp app) => find.bySemanticsLabel(app.l10n.chatRecord);

RecorderStage _stage(TestApp app) => app.read(recorderProvider(_zeynep)).stage;

Json _voiceIn(Json message) => message.object('voice', (voice) => voice);

/// The file comes from the real file system of this computer, step by step.
Future<void> _upload(WidgetTester tester) async {
  for (var i = 0; i < 12; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 20)),
    );
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  _testVoice('held, spoken, let go: it is on its way', (
    tester,
    app,
    mic,
  ) async {
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(seconds: 1),
    );
    expect(_stage(app), RecorderStage.held);
    mic.hear(wave);
    await tester.pump(const Duration(seconds: 3));
    expect(find.text('0:04'), findsOne);
    expect(find.text(app.l10n.chatSlideToCancel), findsOne);

    await finger.up();
    await _upload(tester);
    expect(app.server.called('POST $familyPath/media'), hasLength(1));
    final body = app.server.called('POST $_toZeynep').single.body! as Json;
    expect(body['kind'], 'voice');
    expect(_voiceIn(body)['mediaId'], 'new');
    expect(_voiceIn(body)['ms'], closeTo(4000, 200));
    expect(_voiceIn(body)['wave'], hasLength(48));
    expect(find.byType(VoicePlayer), findsOne);
    expect(
      find.textContaining(app.l10n.chatSent, findRichText: true),
      findsOne,
    );
  });

  _testVoice('without internet it waits like every other message', (
    tester,
    app,
    mic,
  ) async {
    app.setOnline(false);
    await tester.pump();
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(seconds: 2),
    );
    await finger.up();
    await tester.settle();
    expect(find.byType(VoicePlayer), findsOne);
    expect(find.text(app.l10n.chatWaiting), findsOne);
    expect(app.server.called('POST $_toZeynep'), isEmpty);
    app.setOnline(true);
    await tester.pump(const Duration(seconds: 3));
    await _upload(tester);
    expect(app.server.called('POST $_toZeynep'), hasLength(1));
    expect(find.text(app.l10n.chatWaiting), findsNothing);
  });

  for (final isSentAnew in [true, false]) {
    _testVoice(
      'after a day of waiting it is ${isSentAnew ? 'sent anew' : 'deleted'}',
      (tester, app, mic) async {
        app.setOnline(false);
        await tester.pump();
        final finger = await holdDown(
          tester,
          _microphone(app),
          const Duration(seconds: 2),
        );
        await finger.up();
        await tester.settle();
        await tester.pump(const Duration(hours: 24, minutes: 1));
        // The last attempt still reads the file, in the time of this computer.
        await _upload(tester);
        app.setOnline(true);
        await tester.pump(const Duration(seconds: 3));
        await _upload(tester);
        expect(app.server.called('POST $familyPath/media'), isEmpty);
        final failed = find.textContaining(
          app.l10n.chatFailed,
          findRichText: true,
        );
        expect(failed, findsOne, reason: 'nothing goes by itself');

        if (isSentAnew) {
          await tester.tap(failed);
          await _upload(tester);
          expect(app.server.called('POST $familyPath/media'), hasLength(1));
          final sent = app.server.called('POST $_toZeynep').single;
          expect(_voiceIn(sent.body! as Json)['mediaId'], 'new');
          expect(find.byType(VoicePlayer), findsOne);
        } else {
          // The middle of a short one lies between its button and its voice.
          await tester.longPress(find.byType(VoicePlayer), warnIfMissed: false);
          await tester.settle();
          await tester.tap(find.text(app.l10n.coreDelete));
          await tester.settle();
          expect(find.byType(VoicePlayer), findsNothing);
          expect(app.read(unsentProvider(_zeynep)), isEmpty);
          expect(app.server.called('POST $_toZeynep'), isEmpty);
        }
        expect(failed, findsNothing);
      },
    );
  }

  _testVoice('only tapped: nothing is sent, and one learns how it works', (
    tester,
    app,
    mic,
  ) async {
    await tester.tap(_microphone(app));
    await tester.settle();
    expect(_stage(app), RecorderStage.idle);
    expect(find.text(app.l10n.chatHoldToTalk), findsOne);
    expect(app.server.called('POST $familyPath/media'), isEmpty);
    expect(mic.calls, ['start', 'stop']);
  });

  _testVoice('slid away: thrown away, and it can be brought back', (
    tester,
    app,
    mic,
  ) async {
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(seconds: 3),
    );
    await finger.moveBy(const Offset(-60, 4));
    await tester.pump();
    expect(_stage(app), RecorderStage.held, reason: 'not far enough yet');
    await finger.moveBy(const Offset(-70, 0));
    await tester.settle();
    expect(_stage(app), RecorderStage.idle);
    await finger.up();
    await tester.settle();
    expect(find.text(app.l10n.chatDiscarded), findsOne);

    await tester.tap(find.text(app.l10n.chatUndo));
    await tester.settle();
    expect(_stage(app), RecorderStage.ready);
    await tester.tap(find.bySemanticsLabel(app.l10n.chatSend));
    await _upload(tester);
    expect(app.server.called('POST $_toZeynep'), hasLength(1));
  });

  _testVoice('slid up to the lock: both hands are free', (
    tester,
    app,
    mic,
  ) async {
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(seconds: 1),
    );
    await finger.moveBy(const Offset(0, -80));
    await finger.up();
    await tester.settle();
    expect(_stage(app), RecorderStage.handsFree);
    await tester.pump(const Duration(seconds: 5));
    expect(find.text('0:06'), findsOne);

    await tester.tap(find.bySemanticsLabel(app.l10n.chatStop));
    await tester.settle();
    expect(_stage(app), RecorderStage.ready);
    expect(find.byType(VoicePlayer), findsOne, reason: 'to be heard first');
    await tester.tap(find.text(app.l10n.coreDelete));
    await tester.settle();
    expect(_stage(app), RecorderStage.idle);
    expect(find.byType(TextField), findsOne);
    expect(app.server.called('POST $familyPath/media'), isEmpty);
  });

  for (final language in FbLanguage.values) {
    for (final scale in [1.0, 2.0]) {
      _testVoice(
        'with free hands both words are whole, ${language.code} x$scale',
        look: Look(language: language, textScale: scale),
        (tester, app, mic) async {
          final finger = await holdDown(
            tester,
            _microphone(app),
            const Duration(seconds: 1),
          );
          mic.hear([...wave, ...wave]);
          await finger.moveBy(const Offset(0, -80));
          await finger.up();
          await tester.pump(const Duration(seconds: 1));
          expect(_stage(app), RecorderStage.handsFree);

          void expectRoomFor(String said) {
            final all = textsOnScreen(tester);
            final delete = all.singleWhere(
              (text) => text.words == app.l10n.coreDelete,
            );
            final other = all.singleWhere((text) => text.words == said);
            for (final text in [delete, other]) {
              expect(text.brokenWord, isNull);
              expect(
                text.size,
                greaterThanOrEqualTo(text.styleSize * scale - 0.1),
                reason: text.words,
              );
            }
            expect(delete.area.overlaps(other.area), isFalse);
            final circle = tester.getRect(
              find.bySemanticsLabel(app.l10n.chatSend),
            );
            expect(other.area.overlaps(circle), isFalse);
            expect(other.area.bottom, lessThanOrEqualTo(800));
          }

          expectRoomFor(app.l10n.chatSend);
          mic.hear(List.filled(Recorder.silentAfter, 0));
          await tester.pump(const Duration(seconds: 4));
          expectRoomFor(app.l10n.chatHearsNothing);
        },
      );
    }
  }

  _testVoice('at two minutes it is sent, whatever the finger does', (
    tester,
    app,
    mic,
  ) async {
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(seconds: 1),
    );
    await tester.pump(const Duration(seconds: 119));
    await tester.pump(const Duration(milliseconds: 100));
    await _upload(tester);
    expect(_stage(app), RecorderStage.idle);
    final body = app.server.called('POST $_toZeynep').single.body! as Json;
    expect(_voiceIn(body)['ms'], 120000);
    await finger.up();
    await tester.settle();
    expect(app.server.called('POST $_toZeynep'), hasLength(1));
  });

  _testVoice('a call comes: what was said waits to be sent', (
    tester,
    app,
    mic,
  ) async {
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(seconds: 4),
    );
    mic.interrupt();
    await tester.settle();
    expect(find.text(app.l10n.chatInterrupted), findsOne);
    await finger.up();
    await tester.settle();
    expect(_stage(app), RecorderStage.ready, reason: 'nothing goes by itself');
    expect(app.server.called('POST $familyPath/media'), isEmpty);
    await tester.tap(find.bySemanticsLabel(app.l10n.chatSend));
    await _upload(tester);
    expect(app.server.called('POST $_toZeynep'), hasLength(1));
  });

  _testVoice('no permission: the way to it is shown, writing still works', (
    tester,
    app,
    mic,
  ) async {
    mic
      ..isAllowedAlready = false
      ..saysYes = false;
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(milliseconds: 500),
    );
    await finger.up();
    await tester.settle();
    expect(find.text(app.l10n.chatNotAllowedTitle), findsOne);
    await tester.tap(find.text(app.l10n.coreClose));
    await tester.settle();
    expect(find.byType(TextField), findsOne);
    expect(app.phone.core.calls, isNot(contains('openAppSettings')));
  });

  _testVoice('refused before: from the settings of the phone right back', (
    tester,
    app,
    mic,
  ) async {
    mic
      ..isAllowedAlready = false
      ..saysYes = false;
    Future<void> goToSettings({required bool allows}) async {
      final finger = await holdDown(
        tester,
        _microphone(app),
        const Duration(milliseconds: 500),
      );
      await finger.up();
      await tester.settle();
      mic.isAllowedAlready = allows;
      await tester.tap(find.text(app.l10n.chatNotAllowedOpen));
      await tester.settle();
      expect(find.text(app.l10n.chatNotAllowedTitle), findsNothing);
    }

    await goToSettings(allows: false);
    expect(app.phone.core.calls, contains('openAppSettings'));
    expect(find.text(app.l10n.chatAllowedNow), findsNothing);
    await goToSettings(allows: true);
    expect(find.text(app.l10n.chatAllowedNow), findsOne);
  });

  _testVoice('just allowed: one hears that it has to be held again', (
    tester,
    app,
    mic,
  ) async {
    mic.isAllowedAlready = false;
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(milliseconds: 500),
    );
    await finger.up();
    await tester.settle();
    expect(find.text(app.l10n.chatAllowedNow), findsOne);
    expect(_stage(app), RecorderStage.idle);
  });

  _testVoice('the phone is full: it says so', (tester, app, mic) async {
    mic.problem = const FileSystemException('No space left on device');
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(milliseconds: 500),
    );
    await finger.up();
    await tester.settle();
    expect(find.text(app.l10n.chatNoRoom), findsOne);
  });

  _testVoice('it could not be written: nothing pretends to be sent', (
    tester,
    app,
    mic,
  ) async {
    mic.bytes = 0;
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(seconds: 3),
    );
    await finger.up();
    await tester.settle();
    expect(find.text(app.l10n.chatRecordLost), findsOne);
    expect(find.byType(VoicePlayer), findsNothing);
  });

  _testVoice('the page is left while talking: it waits there', (
    tester,
    app,
    mic,
  ) async {
    app.router.go(Links.messages);
    await tester.settle();
    app.router.push(Links.chat(_zeynep)).ignore();
    await tester.settle();
    final finger = await holdDown(
      tester,
      _microphone(app),
      const Duration(seconds: 1),
    );
    await finger.moveBy(const Offset(0, -80));
    await finger.up();
    await tester.pump(const Duration(seconds: 4));
    app.router.pop();
    await tester.settle();
    expect(mic.calls, contains('stop'), reason: 'nobody is heard in secret');

    app.router.push(Links.chat(_zeynep)).ignore();
    await tester.settle();
    expect(find.byType(VoicePlayer), findsOne);
    expect(find.text(app.l10n.chatInterrupted), findsOne);
  });

  _testVoice('the app goes away while talking: it stops listening', (
    tester,
    app,
    mic,
  ) async {
    await holdDown(tester, _microphone(app), const Duration(seconds: 2));
    tester.binding
      ..handleAppLifecycleStateChanged(AppLifecycleState.inactive)
      ..handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    await tester.settle();
    expect(_stage(app), RecorderStage.ready);
    tester.binding
      ..handleAppLifecycleStateChanged(AppLifecycleState.inactive)
      ..handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.settle();
  });

  _testVoice('a screen reader records with one tap', (tester, app, mic) async {
    tester.semantics.tap(find.semantics.byLabel(app.l10n.chatRecord));
    await tester.settle();
    expect(_stage(app), RecorderStage.handsFree);
    await tester.pump(const Duration(seconds: 2));
    await tester.tap(find.bySemanticsLabel(app.l10n.chatSend).last);
    await _upload(tester);
    expect(app.server.called('POST $_toZeynep'), hasLength(1));
  });

  testApp('a voice is played, its speed changes with a tap', (
    tester,
    app,
  ) async {
    usePhoneFolder();
    final speaker = FakeLoudspeaker();
    teachChat(app);
    await tester.runAsync(() async {
      final path = await app.read(recordingsProvider).place('f7');
      File(path).writeAsBytesSync([1]);
    });
    await app.open(tester, path: Links.chat(familyId));
    await tester.settle();
    expect(find.text('0:18'), findsOne);
    await tester.tap(find.bySemanticsLabel(app.l10n.chatPlay));
    await tester.settle();
    expect(speaker.calls, contains('play'));
    speaker.at(const Duration(seconds: 6));
    await tester.pump();
    expect(find.text('0:06'), findsOne);

    await tester.tap(find.text('0:06'));
    await tester.settle();
    expect(speaker.calls.last, 'speed 1.5');
    await tester.tap(find.bySemanticsLabel(app.l10n.chatPause));
    await tester.settle();
    expect(speaker.calls.last, 'pause');
  });

  testApp('a tap on the wave goes to that place, playing or paused', (
    tester,
    app,
  ) async {
    usePhoneFolder();
    final speaker = FakeLoudspeaker();
    teachChat(app);
    await tester.runAsync(() async {
      final path = await app.read(recordingsProvider).place('f7');
      File(path).writeAsBytesSync([1]);
    });
    await app.open(tester, path: Links.chat(familyId));
    await tester.settle();
    await tester.tap(find.bySemanticsLabel(app.l10n.chatPlay));
    await tester.settle();
    final wave = tester.getRect(
      find.descendant(
        of: find.byType(VoicePlayer),
        matching: find.byType(Waveform),
      ),
    );
    await tester.tapAt(wave.centerLeft + Offset(wave.width / 2, 0));
    await tester.settle();
    expect(speaker.calls.last, 'seek 9');
    expect(find.text('0:09'), findsOne);

    await tester.tap(find.bySemanticsLabel(app.l10n.chatPause));
    await tester.settle();
    await tester.tapAt(wave.centerLeft + Offset(wave.width / 3, 0));
    await tester.settle();
    expect(speaker.calls.last, 'seek 6');
    expect(find.text('0:06'), findsOne);
    expect(find.bySemanticsLabel(app.l10n.chatPlay), findsOne);
  });

  testApp('the voice of somebody else is fetched and played', (
    tester,
    app,
  ) async {
    final folder = usePhoneFolder();
    final speaker = FakeLoudspeaker();
    teachChat(app);
    app.replace.add(
      mediaProvider.overrideWith(
        (ref) => MediaStore(
          download: ref.read(apiProvider).bytes,
          folder: () async => folder,
        ),
      ),
    );
    app.server.answer('GET /media/sound-f7', Uint8List.fromList([1, 2, 3]));
    await app.open(tester, path: Links.chat(familyId));
    await tester.settle();
    await tester.tap(find.bySemanticsLabel(app.l10n.chatPlay));
    await tester.settle();
    expect(app.server.called('GET /media/sound-f7'), hasLength(1));
    expect(speaker.calls.last, 'play');
    expect(find.bySemanticsLabel(app.l10n.chatPause), findsOne);
  });

  testApp('a voice that is gone after 90 days says so', (tester, app) async {
    teachChat(
      app,
      messages: {
        familyId: [
          messageJson(
            'gone',
            from: 'can',
            at: at(12, 0, day: 91),
            voiceSeconds: 9,
            hasSound: false,
          ),
        ],
      },
    );
    await app.open(tester, path: Links.chat(familyId));
    await tester.settle();
    expect(find.text(app.l10n.chatVoiceGone), findsOne);
    expect(find.byType(VoicePlayer), findsNothing);
  });
}
