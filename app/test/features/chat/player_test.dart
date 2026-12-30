import 'dart:async';
import 'dart:io';

import 'package:fake_async/fake_async.dart';
import 'package:fambrella/features/chat/data/player.dart';
import 'package:fambrella/features/chat/data/recordings.dart';

import 'chat_samples.dart';

const _second = Duration(seconds: 1);

/// The player of the family conversation: three voice messages, a text between the last
/// two. All sounds are already on the phone.
class _Desk {
  _Desk(this.time, this.app) {
    teachChat(
      app,
      messages: {
        familyId: [
          messageJson('v1', from: 'can', at: at(8, 0), voiceSeconds: 5),
          messageJson('v2', from: 'can', at: at(8, 1), voiceSeconds: 7),
          messageJson('t', from: 'can', at: at(8, 2), body: 'Tamam'),
          messageJson('v3', from: 'can', at: at(8, 3), voiceSeconds: 9),
        ],
      },
    );
    app.container
      ..listen(timelineProvider(familyId), (_, _) {})
      ..listen(_provider, (_, _) {});
    time.elapse(_second);
    for (final id in ['v1', 'v2', 'v3']) {
      File(done(app.read(recordingsProvider).place(id))).writeAsBytesSync([1]);
    }
  }

  static final _provider = playerProvider(familyId);

  final FakeAsync time;
  final TestApp app;

  Player get player => app.read(_provider.notifier);
  Playback get now => app.read(_provider);
  ChatMessage get first =>
      app.read(timelineProvider(familyId)).value!.value.messages.first;

  T done<T>(Future<T> call) {
    late T result;
    unawaited(call.then((value) => result = value));
    time.flushMicrotasks();
    return result;
  }

  bool toggle(String id) => done(player.toggle(id, mediaId: 'sound-$id'));
}

void _testSound(
  String description,
  void Function(_Desk desk, FakeLoudspeaker speaker) body,
) => testData(description, (time, app) {
  usePhoneFolder();
  final speaker = FakeLoudspeaker();
  body(_Desk(time, app), speaker);
});

void main() {
  _testSound('plays, pauses and goes on where it was', (d, speaker) {
    expect(d.toggle('v1'), isTrue);
    expect(d.now.id, 'v1');
    expect(d.now.isPlaying, isTrue);
    speaker.at(_second * 2);
    d.toggle('v1');
    expect((d.now.isPlaying, d.now.position), (false, _second * 2));
    d.toggle('v1');
    expect(d.now.isPlaying, isTrue);
    expect(speaker.calls.where((call) => call.startsWith('load')), [
      'load v1.m4a',
    ]);
  });

  _testSound('goes on with the next voice, but not over a text', (d, speaker) {
    d.toggle('v1');
    speaker.finish();
    d.time.flushMicrotasks();
    expect((d.now.id, d.now.isPlaying), ('v2', true));
    speaker.finish();
    d.time.flushMicrotasks();
    expect((d.now.id, d.now.isPlaying), (null, false));
  });

  _testSound('the speed stays for the next one and after a restart', (
    d,
    speaker,
  ) {
    d.toggle('v1');
    d.done(d.player.changeSpeed());
    expect(d.now.speed, 1.5);
    d.toggle('v3');
    expect(d.now.speed, 1.5);
    d
      ..done(d.player.changeSpeed())
      ..done(d.player.changeSpeed());
    expect(d.now.speed, 1);
    d.done(d.player.changeSpeed());

    d.app.container.invalidate(_Desk._provider);
    d.time.flushMicrotasks();
    d.app.read(_Desk._provider);
    d.time.flushMicrotasks();
    expect(d.now.speed, 1.5);
  });

  _testSound('what was played is not new any more', (d, speaker) {
    d.app.container.listen(heardProvider, (_, _) {});
    d.time.flushMicrotasks();
    expect(d.app.read(heardProvider).isNew(d.first), isTrue);
    d.toggle('v1');
    expect(d.app.read(heardProvider).isNew(d.first), isFalse);

    // Also after a restart.
    d.app.container.invalidate(heardProvider);
    d.app.read(heardProvider);
    d.time.flushMicrotasks();
    expect(d.app.read(heardProvider).since, isNotNull);
    expect(d.app.read(heardProvider).isNew(d.first), isFalse);
  });

  _testSound('a new phone does not call weeks of old voices new', (d, speaker) {
    d.app.container.listen(heardProvider, (_, _) {});
    d.time.flushMicrotasks();
    final old = ChatMessage.fromJson(
      messageJson('x', from: 'can', at: at(8, 0, day: 40), voiceSeconds: 3),
    );
    expect(d.app.read(heardProvider).isNew(old), isFalse);
  });

  _testSound('another one is tapped while the first still loads', (d, speaker) {
    unawaited(d.player.toggle('v1', mediaId: 'sound-v1'));
    unawaited(d.player.toggle('v3', mediaId: 'sound-v3'));
    d.time.flushMicrotasks();
    expect((d.now.id, d.now.isPlaying), ('v3', true));
    expect(speaker.calls, isNot(contains('load v1.m4a')));
  });

  _testSound('a sound that cannot be fetched leaves the button free', (
    d,
    speaker,
  ) {
    expect(d.toggle('elsewhere'), isFalse);
    expect((d.now.id, d.now.isLoading), (null, false));
  });

  _testSound('a broken file says so, and the next one plays', (d, speaker) {
    speaker.problem = Exception('not a sound');
    expect(d.toggle('v1'), isFalse);
    expect(d.now.id, isNull);
    speaker.problem = null;
    expect(d.toggle('v3'), isTrue);
  });

  _testSound('a call pauses it', (d, speaker) {
    d.toggle('v1');
    speaker.interrupt();
    expect((d.now.id, d.now.isPlaying), ('v1', false));
  });
}
