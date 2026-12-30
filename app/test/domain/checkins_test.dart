import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fake_async/fake_async.dart';

import '../support/app.dart';

const _question = '$familyPath/checkins/question';
const _answer = 'POST $_question/answer';
const _ok = 'POST $familyPath/ok';
const _ask = 'POST $familyPath/checkins';

void main() {
  CheckinActions actions(TestApp app) => app.read(checkinActionsProvider);

  /// Mehmet has asked Ayşe, who holds this phone.
  final toMe = checkinJson(from: ['mehmet'], to: 'ayse', first: ['mehmet']);

  testData(
    '"İyiyim" is on screen at once, and without internet it keeps its time',
    (time, app) {
      app.server.checkins([toMe]);
      final mine = app.container.listen(questionToMeProvider, (_, _) {});
      final page = app.container.listen(checkinProvider('question'), (_, _) {});
      final waits = app.container.listen(okIsWaitingProvider, (_, _) {});
      time.elapse(const Duration(seconds: 1));
      expect(mine.read()!.id, 'question');

      app.setOnline(false);
      unawaited(actions(app).sayOk(question: mine.read()));
      time.elapse(const Duration(seconds: 1));
      expect(mine.read(), isNull);
      expect(page.read().value!.value.state, CheckinState.ok);
      expect(waits.read(), isTrue);

      app.server.on(_answer, (_) {
        final answered = {
          ...toMe,
          'state': 'ok',
          'endedBy': 'answer',
          'endedAt': ago(Duration.zero),
        };
        app.server.checkins([answered]);
        return answered;
      });
      time.elapse(const Duration(minutes: 20));
      app.setOnline(true);
      time.elapse(const Duration(seconds: 5));
      expect(app.server.called(_answer).single.body, {
        'answer': 'ok',
        'note': null,
        'at': timeToJson(shotTime.add(const Duration(seconds: 1))),
      });
      expect(waits.read(), isFalse);
      expect(mine.read(), isNull);
    },
  );

  testData('what the server refuses for good is not shown as said', (
    time,
    app,
  ) {
    app.server
      ..checkins([toMe])
      ..on(_answer, (_) => throw const FakeError(403, 'forbidden'));
    final mine = app.container.listen(questionToMeProvider, (_, _) {});
    time.elapse(const Duration(seconds: 1));
    unawaited(actions(app).sayOk(question: mine.read()));
    time.elapse(const Duration(seconds: 5));
    expect(mine.read(), isNotNull);
  });

  testData('"İyiyim" to the family answers the open question as well', (
    time,
    app,
  ) {
    app.server
      ..checkins([toMe, checkinJson(id: 'other')])
      ..on(_ok, (_) => throw const LostAnswer());
    final mine = app.container.listen(questionToMeProvider, (_, _) {});
    final other = app.container.listen(
      openQuestionProvider('kemal'),
      (_, _) {},
    );
    time.elapse(const Duration(seconds: 1));
    unawaited(actions(app).sayOk());
    time.elapse(const Duration(milliseconds: 100));
    expect(mine.read(), isNull);
    // Only mine: nobody has answered for Kemal.
    expect(other.read()!.id, 'other');
  });

  testData('pressed twice it is said once, a few words always go', (time, app) {
    app.server.answer(_ok, null);
    app.container.listen(familyNowProvider, (_, _) {});
    time.elapse(const Duration(seconds: 1));
    void say([String? note]) {
      unawaited(actions(app).sayOk(note: note));
      time.elapse(const Duration(seconds: 5));
    }

    say();
    say();
    expect(app.server.called(_ok), hasLength(1));
    say('Eve vardım');
    expect(
      app.server.called(_ok).last.body,
      containsPair('note', 'Eve vardım'),
    );
    time.elapse(const Duration(minutes: 1));
    say();
    final all = app.server.called(_ok);
    expect(all, hasLength(3));
    expect({for (final one in all) (one.body! as Json)['id']}, hasLength(3));
  });

  testData('it tells whether the server has it, and does not wait long', (
    time,
    app,
  ) {
    app.server.answer(_ok, null);
    app.container.listen(familyNowProvider, (_, _) {});
    app.container.listen(okIsWaitingProvider, (_, _) {});
    time.elapse(const Duration(seconds: 1));
    bool? say() {
      bool? hasIt;
      unawaited(actions(app).sayOk().then((value) => hasIt = value));
      time.elapse(const Duration(milliseconds: 1600));
      return hasIt;
    }

    expect(say(), isTrue);
    time.elapse(const Duration(minutes: 2));
    app.setOnline(false);
    expect(say(), isFalse);
    // Pressed again: still on its way, and not a second one.
    expect(say(), isFalse);
    app.setOnline(true);
    time.elapse(const Duration(seconds: 5));
    expect(app.server.called(_ok), hasLength(2));
  });

  testData('refused it is said so, and the next one is sent at once', (
    time,
    app,
  ) {
    app.server.answer(
      _ok,
      const FakeError(403, 'forbidden', message: 'Bu ailede değilsin.'),
    );
    app.container.listen(familyNowProvider, (_, _) {});
    time.elapse(const Duration(seconds: 1));
    Object? problem;
    unawaited(
      actions(
        app,
      ).sayOk().then<void>((_) {}, onError: (Object error) => problem = error),
    );
    time.elapse(const Duration(seconds: 2));
    expect((problem! as ApiError).status, 403);

    app.server.answer(_ok, null);
    bool? hasIt;
    unawaited(actions(app).sayOk().then((value) => hasIt = value));
    time.elapse(const Duration(seconds: 2));
    expect(hasIt, isTrue);
    expect(app.server.called(_ok), hasLength(2));
    // The one that was refused does not stay behind.
    expect(app.container.read(outboxProvider).items, isEmpty);
  });

  testData('a question is asked now or not at all', (time, app) {
    app.server.answer(_ask, listToJson([checkinJson()]));
    app.container.listen(familyNowProvider, (_, _) {});
    time.elapse(const Duration(seconds: 1));
    final results = <Object>[];
    void ask() {
      unawaited(
        actions(app)
            .ask(['kemal'], requestId: 'one')
            .then<void>(results.add, onError: results.add),
      );
      time.elapse(const Duration(seconds: 10));
    }

    app.setOnline(false);
    ask();
    expect(results.single, isA<ApiError>());
    app.setOnline(true);
    time.elapse(const Duration(minutes: 5));
    expect(app.server.called(_ask), isEmpty);

    ask();
    expect((results.last as List<Checkin>).single.toId, 'kemal');
    expect(app.server.called(_ask).single.body, {
      'id': 'one',
      'memberIds': ['kemal'],
    });
  });

  group('"Yardım lazım"', () {
    /// What came back: the id of an SOS, or null when the family has been told.
    String? press(FakeAsync time, TestApp app) {
      app.server.checkins([toMe]);
      app.container.listen(familyNowProvider, (_, _) {});
      time.elapse(const Duration(seconds: 1));
      Object? result = 'nothing';
      unawaited(
        actions(app)
            .callForHelp('question')
            .then((id) => result = id, onError: (Object e) => result = e),
      );
      time.elapse(const Duration(seconds: 9));
      return result as String?;
    }

    testData('reaches the close contacts', (time, app) {
      app.server.answer(_answer, toMe);
      expect(press(time, app), isNull);
      expect(app.phone.alert.calls, isEmpty);
      expect(app.server.called(_answer).single.body, {'answer': 'help'});
    });

    for (final (what, answer) in <(String, FakeAnswer)>[
      ('is refused', (_) => throw const FakeError(410, 'gone')),
      ('gets no answer', (_) => throw const LostAnswer()),
      ('waits for more than eight seconds', (_) => Completer<Object?>().future),
    ]) {
      testData('becomes an SOS when it $what', (time, app) {
        app.server.on(_answer, answer);
        expect(press(time, app), 'sos-1');
        expect(app.phone.alert.calls, ['startSos sos']);
      });
    }

    testData('becomes an SOS without internet', (time, app) {
      app.setOnline(false);
      expect(press(time, app), 'sos-1');
    });
  });

  test('right after "Yardım lazım" nobody is said to have heard it yet', () {
    final at = shotTime.add(const Duration(minutes: 1));
    final asked = Checkin.fromJson(
      checkinJson(
        told: [toldJson('mehmet', Duration.zero, reached: Duration.zero)],
      ),
    );
    expect(asked.told, hasLength(1));
    final called = asked.withHelp(at: at);
    expect(called.state, CheckinState.help);
    expect(called.endedAt, at);
    expect(called.told, isEmpty);
  });

  test('after twelve hours nobody waits for an answer any more', () {
    withClock(Clock.fixed(shotTime), () {
      Checkin asked(Duration ago) =>
          Checkin.fromJson(checkinJson(asked: ago, state: 'open'));
      expect([asked(const Duration(hours: 11))].openTo('kemal'), isNotNull);
      expect([asked(const Duration(hours: 13))].openTo('kemal'), isNull);
    });
  });
}
