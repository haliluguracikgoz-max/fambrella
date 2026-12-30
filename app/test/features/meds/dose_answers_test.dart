import 'package:fambrella/features/meds/data/dose.dart';
import 'package:fambrella/features/meds/data/meds_providers.dart';
import 'package:fambrella/features/meds/data/person_meds.dart';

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
    expect(app.phone.core.calls, contains('reminderDone ${slot.reminderId}'));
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
    expect(
      sent.body,
      containsPair('at', timeToJson(shotTime.add(second))),
    );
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
  });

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
    expect(app.phone.core.calls, contains('reminderDone ${slot.reminderId}'));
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
      ..refused.listen((error) => refused.add(error.message))
      ..give(ayse(app).due!, DoseAnswer.taken);
    time.elapse(second);
    expect(refused, ['Çok geç']);
    expect(ayse(app).due, isNotNull);
    expect(app.read(outboxProvider).items, isEmpty);

    answers.putOff(ayse(app).due!);
    expect(app.phone.core.calls.last, startsWith('snoozeReminder dose:ayse:'));
  });
}
