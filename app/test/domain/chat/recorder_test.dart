import 'dart:async';
import 'dart:io';

import 'package:fake_async/fake_async.dart';

import 'chat_samples.dart';

const _second = Duration(seconds: 1);

/// The recorder of the family conversation with a page that shows it.
class _Desk {
  _Desk(this.time, this.app) {
    page = app.container.listen(_provider, (_, _) {});
  }

  static final _provider = recorderProvider(familyId);

  final FakeAsync time;
  final TestApp app;
  late final ProviderSubscription<RecorderState> page;

  Recorder get recorder => app.read(_provider.notifier);
  RecorderState get now => app.read(_provider);

  /// Runs [call] and what follows from it.
  T done<T>(Future<T> call) {
    late T result;
    unawaited(call.then((value) => result = value));
    time.flushMicrotasks();
    return result;
  }
}

void _testVoice(
  String description,
  void Function(_Desk desk, FakeMicrophone microphone) body,
) => testData(description, (time, app) {
  usePhoneFolder();
  final microphone = FakeMicrophone();
  body(_Desk(time, app), microphone);
});

void main() {
  _testVoice('held, spoken, let go: there is a voice message', (d, mic) {
    expect(d.done(d.recorder.hold()), isNull);
    expect(d.now.stage, RecorderStage.held);
    mic.hear([10, 80, 40, 60]);
    d.time.elapse(_second * 7);
    expect(d.now.length, _second * 7);

    final recording = d.done(d.recorder.take())!;
    expect(recording.length, _second * 7);
    expect(recording.wave, [12, 100, 50, 75]);
    expect(File(recording.path).existsSync(), isTrue);
    expect(d.now.isIdle, isTrue);
    expect(mic.calls, ['start', 'stop']);
  });

  _testVoice('a voice of two minutes has 48 bars and ends by itself', (d, mic) {
    d.done(d.recorder.hold());
    for (var i = 0; i < 1300; i++) {
      mic.hear([i % 100]);
      d.time.elapse(const Duration(milliseconds: 100));
    }
    expect(d.now.stage, RecorderStage.ready);
    expect(d.now.stop, RecorderStop.limit);
    expect(d.now.recording!.length, Recorder.longest);
    expect(d.now.recording!.wave, hasLength(48));
  });

  _testVoice('the screen stays on for as long as somebody speaks', (d, mic) {
    bool isOn() => d.app.phone.core.isScreenKeptOn;
    d.done(d.recorder.begin());
    expect(isOn(), isTrue);
    d.done(d.recorder.end());
    expect(isOn(), isFalse, reason: 'listening to it first is a quiet moment');

    d.done(d.recorder.discard());
    d.done(d.recorder.hold());
    expect(isOn(), isTrue);
    d.done(d.recorder.discard());
    expect(isOn(), isFalse);
  });

  test('a quiet voice has a shape, silence has none', () {
    expect(Recorder.waveOf([0, 0, 0]), [0, 0, 0]);
    expect(Recorder.waveOf([]), [0]);
    expect(Recorder.waveOf([2, 4, 2]), [10, 20, 10]);
    expect(Recorder.waveOf([20, 40, 10]), [50, 100, 25]);
  });

  _testVoice('the finger is gone before the microphone is open', (d, mic) {
    mic.opening = Completer();
    unawaited(d.recorder.hold());
    d.time.flushMicrotasks();
    expect(d.now.stage, RecorderStage.starting);

    unawaited(d.recorder.discard());
    expect(d.now.isIdle, isTrue, reason: 'the button is free at once');
    mic.opening!.complete();
    d.time.flushMicrotasks();
    expect(mic.calls, ['start', 'stop'], reason: 'nothing goes on listening');
    expect(d.now.isIdle, isTrue);
  });

  _testVoice('pressed twice in a row, only the second one records', (d, mic) {
    final slow = mic.opening = Completer();
    unawaited(d.recorder.hold());
    d.time.flushMicrotasks();
    unawaited(d.recorder.discard());
    unawaited(d.recorder.hold());
    d.time.flushMicrotasks();
    slow.complete();
    d.time.elapse(_second * 2);
    expect(mic.calls, ['start', 'stop', 'start']);
    expect(d.now.stage, RecorderStage.held);
    expect(d.done(d.recorder.take())!.length, _second * 2);
  });

  _testVoice('the finger is at the lock before the microphone is open', (
    d,
    mic,
  ) {
    mic.opening = Completer();
    unawaited(d.recorder.hold());
    d.time.flushMicrotasks();
    d.recorder.lock();
    mic.opening!.complete();
    d.time.flushMicrotasks();
    expect(d.now.stage, RecorderStage.handsFree);
  });

  _testVoice('asks for the microphone once and says what comes next', (d, mic) {
    mic.isAllowedAlready = false;
    expect(d.done(d.recorder.hold()), RecorderProblem.allowedNow);
    expect(d.now.isIdle, isTrue);
    expect(d.done(d.recorder.hold()), isNull);
    expect(mic.calls, ['ask', 'start']);
  });

  _testVoice('without the permission nothing is recorded', (d, mic) {
    mic
      ..isAllowedAlready = false
      ..saysYes = false;
    expect(d.done(d.recorder.hold()), RecorderProblem.notAllowed);
    expect(d.now.isIdle, isTrue);
    expect(mic.calls, ['ask']);
  });

  _testVoice('a full phone and a microphone in use are told apart', (d, mic) {
    mic.problem = const FileSystemException('No space left on device');
    expect(d.done(d.recorder.hold()), RecorderProblem.noRoom);
    mic.problem = Exception('busy');
    expect(d.done(d.recorder.hold()), RecorderProblem.failed);
    mic.problem = null;
    expect(d.done(d.recorder.hold()), isNull);
  });

  _testVoice('a call cuts it: what was said is still there', (d, mic) {
    d.done(d.recorder.hold());
    mic.hear([50]);
    d.time.elapse(_second * 4);
    mic.interrupt();
    d.time.flushMicrotasks();
    expect(d.now.stage, RecorderStage.ready);
    expect(d.now.stop, RecorderStop.interruption);
    expect(d.done(d.recorder.take())!.length, _second * 4);
  });

  _testVoice('something else has the microphone: only silence comes', (d, mic) {
    d.done(d.recorder.hold());
    mic.hear([40, ...List.filled(47, 0)]);
    expect(d.now.hearsNothing, isFalse);
    mic.hear([0]);
    expect(d.now.hearsNothing, isTrue);
    mic.hear([12]);
    expect(d.now.hearsNothing, isFalse);
  });

  _testVoice('thrown away by mistake: it can be brought back', (d, mic) {
    d.done(d.recorder.hold());
    d.time.elapse(_second * 3);
    final recording = d.done(d.recorder.discard())!;
    expect(d.now.isIdle, isTrue);
    d.recorder.restore(recording);
    expect(d.now.stage, RecorderStage.ready);
    expect(d.done(d.recorder.take())!.id, recording.id);
  });

  _testVoice('leaving the page keeps what was said', (d, mic) {
    d.done(d.recorder.begin());
    d.time.elapse(_second * 5);
    unawaited(d.recorder.interrupt());
    d.page.close();
    d.time.elapse(const Duration(minutes: 5));
    expect(d.now.stage, RecorderStage.ready);
    expect(d.now.length, _second * 5);
    expect(mic.calls, isNot(contains('dispose')));

    d.done(d.recorder.take());
    d.time.elapse(_second);
    expect(mic.calls.last, 'dispose', reason: 'nobody needs it any more');
  });

  _testVoice('Android closes the app: what waited is there again', (d, mic) {
    Recording? afterRestart() {
      d.app.container.invalidate(recorderProvider(familyId));
      expect(d.now.isIdle, isTrue);
      d.time.flushMicrotasks();
      return d.now.recording;
    }

    d.done(d.recorder.hold());
    mic.hear(wave);
    d.time.elapse(_second * 5);
    d.done(d.recorder.interrupt());
    final said = d.now.recording!;
    for (var i = 0; i < 2; i++) {
      final found = afterRestart()!;
      expect(found.id, said.id);
      expect(found.path, said.path);
      expect(found.length, said.length);
      expect(found.wave, said.wave);
      expect(d.now.stop, RecorderStop.interruption, reason: 'it says why');
    }

    // Thrown away, brought back, sent.
    d.done(d.recorder.discard());
    expect(afterRestart(), isNull);
    d.recorder.restore(said);
    expect(afterRestart(), isNotNull);
    expect(d.done(d.recorder.take())!.id, said.id);
    expect(afterRestart(), isNull);
  });

  _testVoice('less than a second is not worth keeping', (d, mic) {
    d.done(d.recorder.hold());
    d.time.elapse(const Duration(milliseconds: 700));
    d.done(d.recorder.interrupt());
    expect(d.now.isIdle, isTrue);
  });

  _testVoice('a recording the phone could not write is not sent', (d, mic) {
    mic.bytes = 100;
    d.done(d.recorder.hold());
    d.time.elapse(_second * 3);
    expect(d.done(d.recorder.take()), isNull);
    expect(d.now.isIdle, isTrue);
  });

  _testVoice('old recordings go, those that wait stay', (d, mic) {
    final recordings = d.app.read(recordingsProvider);
    String place(String id, Duration age) {
      final path = d.done(recordings.place(id));
      File(path)
        ..writeAsBytesSync([1])
        ..setLastModifiedSync(shotTime.subtract(age));
      return path;
    }

    final old = place('old', const Duration(days: 8));
    final waiting = place('waiting', const Duration(days: 30));
    final fresh = place('fresh', const Duration(days: 1));
    d.done(recordings.tidy(waiting: {'waiting'}));
    expect(File(old).existsSync(), isFalse);
    expect(File(waiting).existsSync(), isTrue);
    expect(File(fresh).existsSync(), isTrue);

    d.done(recordings.clear());
    expect(File(fresh).existsSync(), isFalse, reason: 'signed out');
  });
}
