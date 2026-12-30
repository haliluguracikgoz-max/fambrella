import 'package:clock/clock.dart';
import 'package:fambrella/core/server_clock.dart';

import '../support/app.dart';

void main() {
  final phone = DateTime(2026, 12, 30, 9, 41);

  test('is the clock of the phone until the native side knows more', () async {
    final core = FakeCore();
    final time = ServerClock(core, phone: Clock.fixed(phone));
    expect(time.clock.now(), phone);
    await time.follow();
    expect(time.clock.now(), phone);

    var changes = 0;
    time.addListener(() => changes++);
    core.setClockAhead(const Duration(minutes: -10));
    await pumpEventQueue();
    expect(time.clock.now(), DateTime(2026, 12, 30, 9, 31));
    core.setClockAhead(const Duration(minutes: -10));
    await pumpEventQueue();
    // Asked twice it does not wait for an answer that has come already.
    await time.follow();
    expect(changes, 1);
    time.dispose();
  });

  test('a phone that cannot tell does not hold up the start', () async {
    final time = ServerClock(_Mute(), phone: Clock.fixed(phone));
    await time.follow();
    expect(time.clock.now(), phone);
    time.dispose();
  });

  testApp('the day changes with it', (tester, app) async {
    await app.open(tester);
    await tester.settle();
    expect(app.read(dayProvider), DateTime(2026, 12, 30));
    app.phone.core.setClockAhead(const Duration(hours: 15));
    await tester.settle();
    expect(app.read(dayProvider), DateTime(2026, 12, 31));
  });
}

/// A native side that does not know the question yet.
class _Mute extends FakeCore {
  @override
  Stream<Duration> get clockAhead =>
      Stream.error(UnimplementedError('clockAhead'));
}
