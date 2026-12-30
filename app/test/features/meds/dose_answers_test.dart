import 'package:clock/clock.dart';
import 'package:fambrella/domain/meds/meds.dart';

import '../../support/app.dart';
import 'meds_samples.dart';

void main() {
  const second = Duration(seconds: 1);
  const due = 'antibiotic-0-0930';

  PersonMeds ayse(TestApp app) =>
      app.read(familyMedsProvider).value!.value.of('ayse');

  testData('"Aldım" counts at once and ends the reminder', (time, app) {
    MedsServer(app, [antibiotic(), magnesium()]);
    app.container.listen(familyMedsProvider, (_, _) {});
    time.elapse(second);
    final slot = ayse(app).due!;

    app.read(doseAnswersProvider).give(slot, DoseAnswer.taken);
    time.elapse(second);
    expect(ayse(app).waiting, isEmpty);
    expect(app.phone.core.calls, contains('reminderDone ${slot.reminderTag}'));
    final sent = app.server.called('POST $familyPath/doses/$due').single;
    expect(sent.body, {
      'state': 'taken',
      'at': timeToJson(shotTime.add(second)),
    });
  });

  testData('an answer without internet keeps its time and arrives later', (
    time,
    app,
  ) {
    MedsServer(app, [antibiotic()]);
    app.container.listen(familyMedsProvider, (_, _) {});
    time.elapse(second);
    app.setOnline(false);

    app.read(doseAnswersProvider).give(ayse(app).due!, DoseAnswer.taken);
    time.elapse(second);
    expect(ayse(app).waiting, isEmpty);
    expect(ayse(app).lastTaken!.id, due);
    expect(app.server.called('POST $familyPath/doses/$due'), isEmpty);

    time.elapse(const Duration(hours: 3));
    app.setOnline(true);
    time.elapse(const Duration(minutes: 3));
    final sent = app.server.called('POST $familyPath/doses/$due').single;
    expect(sent.body, containsPair('at', timeToJson(shotTime.add(second))));
    expect(ayse(app).lastTaken!.state, DoseState.taken);
  });

  testData('taken back, the dose waits again', (time, app) {
    MedsServer(app, [antibiotic()]);
    app.container.listen(familyMedsProvider, (_, _) {});
    time.elapse(second);
    final slot = ayse(app).due!;
    final answers = app.read(doseAnswersProvider)
      ..give(slot, DoseAnswer.skipped);
    time.elapse(second);
    expect(ayse(app).waiting, isEmpty);
    answers.give(slot, DoseAnswer.due, only: slot.doses);
    time.elapse(second);
    expect(ayse(app).due!.doses.single.id, due);
    // The phone has forgotten about it, and without internet nobody tells it again.
    expect(app.phone.core.calls.last, 'snoozeReminder ${slot.reminderTag} 10');
  });

  testData('taken too early and taken back, the phone rings at its time', (
    time,
    app,
  ) {
    MedsServer(app, [
      medJson('pressure', times: ['11:00']),
    ]);
    app.container.listen(familyMedsProvider, (_, _) {});
    time.elapse(second);
    final next = ayse(app).next!;
    app.read(doseAnswersProvider)
      ..give(DoseSlot([next]), DoseAnswer.taken)
      ..give(DoseSlot([next]), DoseAnswer.due, only: [next]);
    time.elapse(second);
    final minutes = next.dueAt.difference(clock.now()).inMinutes + 1;
    expect(minutes, inInclusiveRange(75, 85));
    expect(
      app.phone.core.calls.last,
      'snoozeReminder ${next.reminderTag} $minutes',
    );
  });

  testData(
    'one dose put right in the week: the other one of its time still rings',
    (time, app) {
      MedsServer(app, [
        medJson('iron', name: 'Demir'),
        medJson('zinc', name: 'Çinko'),
      ]);
      app.container.listen(familyMedsProvider, (_, _) {});
      time.elapse(second);
      final [iron, zinc] = ayse(app).due!.doses;
      app.read(doseAnswersProvider).correct(iron, DoseAnswer.taken);
      time.elapse(second);
      expect(app.phone.core.calls, isNot(contains(startsWith('reminderDone'))));
      app.read(doseAnswersProvider).correct(zinc, DoseAnswer.skipped);
      time.elapse(second);
      expect(
        app.phone.core.calls,
        contains('reminderDone ${zinc.reminderTag}'),
      );
    },
  );

  testData('one of two medicines: the phone goes on ringing for the other', (
    time,
    app,
  ) {
    MedsServer(app, [
      medJson('iron', name: 'Demir'),
      medJson('zinc', name: 'Çinko'),
    ]);
    app.container.listen(familyMedsProvider, (_, _) {});
    time.elapse(second);
    final slot = ayse(app).due!;
    final answers = app.read(doseAnswersProvider)
      ..give(slot, DoseAnswer.taken, only: [slot.doses.first]);
    time.elapse(second);
    expect(ayse(app).due!.doses.single.name, 'Çinko');
    expect(app.phone.core.calls, isNot(contains(startsWith('reminderDone'))));

    answers.give(ayse(app).due!, DoseAnswer.taken);
    time.elapse(second);
    expect(app.phone.core.calls, contains('reminderDone ${slot.reminderTag}'));
  });

  testData('what the server refuses is taken back and told', (time, app) {
    MedsServer(app, [antibiotic()]);
    app.server.on(
      'POST $familyPath/doses/$due',
      (_) => throw const FakeError(410, 'gone', message: 'Çok geç'),
    );
    app.container.listen(familyMedsProvider, (_, _) {});
    time.elapse(second);
    final refused = <String?>[];
    final answers = app.read(doseAnswersProvider)
      ..notCounted.listen((why) => refused.add(why.text(app.l10n)))
      ..give(ayse(app).due!, DoseAnswer.taken);
    time.elapse(second);
    expect(refused, ['Çok geç']);
    expect(ayse(app).due, isNotNull);
    expect(app.read(outboxProvider).items, isEmpty);
    // It rang no more as soon as somebody had pressed. Now it has to ring again.
    expect(app.phone.core.calls.last, startsWith('snoozeReminder dose:ayse:'));

    answers.putOff(ayse(app).due!);
    expect(app.phone.core.calls.last, startsWith('snoozeReminder dose:ayse:'));
  });

  testData('somebody else was quicker: that is said, and nothing rings again', (
    time,
    app,
  ) {
    const quicker = 'Antibiyotik: Mehmet bu dozu zaten işaretledi, saat 09:02.';
    final server = MedsServer(app, [antibiotic()]);
    app.server.on(
      'POST $familyPath/doses/$due',
      (_) => {
        ...server.dose(due),
        'state': 'taken',
        'at': timeToJson(shotTime),
        'by': 'mehmet',
        'counted': false,
        'reason': 'alreadyTaken',
        'message': quicker,
      },
    );
    app.container.listen(familyMedsProvider, (_, _) {});
    time.elapse(second);
    final said = <NotCounted>[];
    app.read(doseAnswersProvider)
      ..notCounted.listen(said.add)
      ..give(ayse(app).due!, DoseAnswer.taken);
    time.elapse(second);
    expect(said.single.isAlready, isTrue);
    expect(said.single.text(app.l10n), quicker);
    expect(
      app.phone.core.calls.where((call) => call.startsWith('snoozeReminder')),
      isEmpty,
    );
  });

  testData('refused when its page is closed, the phone rings again too', (
    time,
    app,
  ) {
    MedsServer(app, [antibiotic()]);
    app.server.on(
      'POST $familyPath/doses/$due',
      (_) => throw const FakeError(410, 'gone', message: 'Çok geç'),
    );
    final page = app.container.listen(familyMedsProvider, (_, _) {});
    time.elapse(second);
    final slot = ayse(app).due!;
    page.close();
    time.elapse(second);
    app.read(doseAnswersProvider).give(slot, DoseAnswer.taken);
    time.elapse(second);
    expect(
      app.phone.core.calls.where((call) => call.contains(slot.reminderTag)),
      [
        'reminderDone ${slot.reminderTag}',
        'snoozeReminder ${slot.reminderTag} 10',
      ],
    );
  });
}
